import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/db/server";

/**
 * Magic-link landing route. Supabase emails the user a link back here; we
 * exchange it for a session, then redirect into the app.
 *
 * Supports both Supabase email flows:
 *   - PKCE `?code=...`            → exchangeCodeForSession
 *   - OTP   `?token_hash=&type=` → verifyOtp  (recommended email template)
 *
 * After a successful exchange, a session cookie is set. The `members` row is
 * provisioned by the DB trigger on first auth-user creation (allowlisted only),
 * so authorization is already in place by the time we reach the dashboard.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = sanitizeNext(searchParams.get("next"));

  const supabase = await createClient();

  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  let ok = false;

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    ok = !error;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    ok = !error;
  }

  if (ok) {
    return NextResponse.redirect(`${origin}${next}`);
  }

  return NextResponse.redirect(`${origin}/auth/auth-error`);
}

/** Only allow same-app relative redirects to avoid open-redirect abuse. */
function sanitizeNext(next: string | null): string {
  if (next && next.startsWith("/") && !next.startsWith("//")) {
    return next;
  }
  return "/dashboard";
}
