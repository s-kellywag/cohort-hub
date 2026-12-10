"use server";

import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { publicEnv, serverEnv } from "@/lib/env";

export type Diagnostic = {
  ran: boolean;
  email?: string;
  config?: {
    siteUrl: string;
    redirectTo: string;
    siteUrlLooksLocal: boolean;
    emailProvider: string;
    hasServiceRoleKey: boolean;
    supabaseUrl: string;
  };
  allowlist?: { found: boolean; status?: string; role?: string };
  memberRow?: { exists: boolean; role?: string };
  authUser?: { exists: boolean; lastSignInAt?: string | null; confirmedAt?: string | null };
  otp?: { attempted: boolean; ok: boolean; errorMessage?: string; errorStatus?: number; errorCode?: string };
  interpretation?: string;
  message?: string;
};

/**
 * Admin-only login diagnostic. Runs the real login-code send path for a given
 * email and returns the ACTUAL result/error (unlike the user-facing flow, which
 * is intentionally opaque). Safe to reveal here because it requires admin.
 *
 * NOTE: a successful run actually emails a one-time code to that address.
 */
export async function runLoginDiagnostic(
  _prev: Diagnostic,
  formData: FormData,
): Promise<Diagnostic> {
  await requireAdmin();

  const parsed = z
    .email()
    .safeParse(String(formData.get("email") ?? "").trim().toLowerCase());
  if (!parsed.success) {
    return { ran: false, message: "Enter a valid email to test." };
  }
  const email = parsed.data;

  const redirectTo = `${publicEnv.siteUrl}/auth/confirm`;
  const siteUrlLooksLocal = /localhost|127\.0\.0\.1/.test(publicEnv.siteUrl);
  const config = {
    siteUrl: publicEnv.siteUrl,
    redirectTo,
    siteUrlLooksLocal,
    emailProvider: serverEnv.emailProvider,
    hasServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
    supabaseUrl: publicEnv.supabaseUrl,
  };

  const admin = createAdminClient();

  // 1. Allowlist
  const { data: allow } = await admin
    .from("allowlist")
    .select("email, status, role")
    .eq("email", email)
    .maybeSingle();
  const allowlist = allow
    ? { found: true, status: allow.status as string, role: allow.role as string }
    : { found: false };

  // 2. Existing member row?
  const { data: mem } = await admin
    .from("members")
    .select("id, role")
    .eq("email", email)
    .maybeSingle();
  const memberRow = mem ? { exists: true, role: mem.role as string } : { exists: false };

  // 3. Existing auth user? (helps see if a prior magic link created one)
  let authUser: Diagnostic["authUser"] = { exists: false };
  try {
    // listUsers is paginated; for a ≤100-person cohort page 1 (perPage 200) covers it.
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    const u = list?.users?.find((x) => (x.email ?? "").toLowerCase() === email);
    if (u) {
      authUser = {
        exists: true,
        lastSignInAt: u.last_sign_in_at ?? null,
        confirmedAt: u.confirmed_at ?? u.email_confirmed_at ?? null,
      };
    }
  } catch (e) {
    console.error("[diagnostic] listUsers failed:", e);
  }

  // 4. Actually attempt the send and capture the real error.
  let otp: Diagnostic["otp"] = { attempted: false, ok: false };
  if (allowlist.found && allowlist.status === "active") {
    const supabase = await createClient();
    // Code-based flow: no emailRedirectTo, the email carries a one-time code.
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: true },
    });
    otp = error
      ? {
          attempted: true,
          ok: false,
          errorMessage: error.message,
          errorStatus: error.status,
          errorCode: (error as { code?: string }).code,
        }
      : { attempted: true, ok: true };
  }

  // 5. Plain-English interpretation
  let interpretation = "";
  if (!allowlist.found) {
    interpretation =
      "This email is NOT on the allowlist, so no code is ever sent. Add it under 'Add members' (apply the migrations first if the table is empty).";
  } else if (allowlist.status !== "active") {
    interpretation = `This email is on the allowlist but status is '${allowlist.status}'. Reactivate it.`;
  } else if (otp?.ok) {
    interpretation =
      "Send succeeded. The email contains a one-time code — enter it on the login page. If no email arrives, check spam, then check the SMTP settings (Authentication → Emails → SMTP).";
  } else if (otp?.errorMessage) {
    const m = otp.errorMessage.toLowerCase();
    if (m.includes("rate")) {
      interpretation =
        "Supabase rate-limited the send. Raise the email rate limit (Authentication → Rate Limits) now that custom SMTP is configured.";
    } else if (m.includes("sending") || m.includes("smtp") || m.includes("email")) {
      interpretation =
        "Supabase failed to send the email — check the custom SMTP settings (host/port/app-password) under Authentication → Emails → SMTP.";
    } else {
      interpretation = `Supabase returned an error: ${otp.errorMessage}`;
    }
  }

  return {
    ran: true,
    email,
    config,
    allowlist,
    memberRow,
    authUser,
    otp,
    interpretation,
  };
}
