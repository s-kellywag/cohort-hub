import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import type { MemberRow } from "@/lib/db/types";
import type { AuthAdapter } from "./types";

/**
 * Supabase implementation of the AuthAdapter.
 *
 * Login model: passwordless one-time email code via Supabase Auth, gated by the
 * allowlist. (We use a typed code rather than a magic link because Microsoft
 * Safe Links at many organizations pre-fetch links and consumes one-time tokens.)
 * Membership is enforced in TWO places:
 *   1. here, at send time (allowlist check before any email goes out), and
 *   2. at the data layer (a `members` row only exists for allowlisted emails,
 *      created by a DB trigger; RLS keys off `members`).
 */
class SupabaseAuthAdapter implements AuthAdapter {
  async sendLoginCode(email: string): Promise<{ ok: true }> {
    const normalized = email.trim().toLowerCase();

    // Pre-auth allowlist check uses the admin client because no session exists
    // yet and RLS would (correctly) hide the allowlist from anonymous callers.
    const admin = createAdminClient();
    const { data: allowed, error: allowErr } = await admin
      .from("allowlist")
      .select("email")
      .eq("email", normalized)
      .eq("status", "active")
      .maybeSingle();

    if (allowErr) {
      // The allowlist query runs with the service-role key. A failure here almost
      // always means SUPABASE_SERVICE_ROLE_KEY is missing/stale in the deploy env
      // (e.g. rotated locally but not updated in Vercel). No code can be sent.
      console.error(
        `[auth] allowlist check failed — likely a wrong/missing SUPABASE_SERVICE_ROLE_KEY: ${allowErr.message}`,
      );
    }

    // Only send a code to allowlisted members. We ALWAYS return { ok: true } so
    // the caller shows the same neutral message either way — never revealing who
    // is on the allowlist. Errors are logged server-side (Vercel logs) only.
    if (allowed) {
      // Create a brand-new person's account first, already confirmed. Otherwise
      // Supabase's first email is a "Confirm your email" link with no code
      // (the "Confirm signup" template), and the code only comes on a second
      // try. Already-existing accounts make this a harmless no-op error.
      const { error: createErr } = await admin.auth.admin.createUser({ email: normalized, email_confirm: true });
      if (createErr) {
        // The account exists already. If an earlier attempt left it
        // unconfirmed, Supabase keeps sending the link email: confirm it now.
        // (members.id is the auth user's id; the trigger made that row.)
        const { data: m } = await admin.from("members").select("id").eq("email", normalized).maybeSingle();
        if (m?.id) {
          const { error: confirmErr } = await admin.auth.admin.updateUserById(m.id, { email_confirm: true });
          if (confirmErr) console.error(`[auth] couldn't confirm account: ${confirmErr.message}`);
        } else if (createErr.status !== 422 && !/already|exists|registered/i.test(createErr.message)) {
          console.error(`[auth] couldn't pre-create account: ${createErr.message} (status ${createErr.status ?? "?"})`);
        }
      }

      const supabase = await createClient();
      // No emailRedirectTo → the email carries the one-time code ({{ .Token }}),
      // not a clickable link. shouldCreateUser provisions the auth user on first
      // login (the DB trigger only creates a member row for allowlisted emails).
      const { error } = await supabase.auth.signInWithOtp({
        email: normalized,
        options: { shouldCreateUser: true },
      });
      if (error) {
        console.error(
          `[auth] signInWithOtp failed for allowlisted email: ${error.message} (status ${error.status ?? "?"})`,
        );
      } else {
        console.info("[auth] login code dispatched to allowlisted email");
      }
    } else {
      console.info("[auth] login attempt for non-allowlisted/revoked email — no code sent");
    }

    return { ok: true };
  }

  async verifyCode(email: string, code: string): Promise<{ ok: boolean }> {
    const supabase = await createClient();
    const normalized = email.trim().toLowerCase();
    const token = code.trim();

    // Try the common email-OTP type first; fall back to "signup" for a brand-new
    // user's first code. A wrong-type attempt doesn't consume the token, so the
    // fallback is safe.
    for (const type of ["email", "signup"] as const) {
      const { error } = await supabase.auth.verifyOtp({
        email: normalized,
        token,
        type,
      });
      if (!error) return { ok: true };
      console.info(`[auth] code verify (${type}) failed: ${error.message}`);
    }
    return { ok: false };
  }

  async getCurrentMember(): Promise<MemberRow | null> {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;

    // RLS allows a member to read their own row; if there's no member row (not
    // allowlisted), this returns null and the user is treated as unauthorized.
    const { data } = await supabase
      .from("members")
      .select(
        "id, email, name, role, created_at, archived_at, lms_ics_url, calendar_token, whatsapp, timezone, home_city, work_start, work_end, cohort_id, is_owner, whatsapp_scope, whatsapp_cohorts",
      )
      .eq("id", user.id)
      .maybeSingle();

    return (data as MemberRow | null) ?? null;
  }

  async signOut(): Promise<void> {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
}

export const auth: AuthAdapter = new SupabaseAuthAdapter();

/**
 * Memoized current-member lookup for a single render/request pass. Use this in
 * Server Components and Server Actions as the canonical "who am I" call.
 */
export const getCurrentMember = cache(async (): Promise<MemberRow | null> => {
  return auth.getCurrentMember();
});
