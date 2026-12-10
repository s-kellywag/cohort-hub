import "server-only";

import type { MemberRow } from "@/lib/db/types";

/**
 * Thin auth adapter interface. Everything the app needs from "auth" lives here,
 * so swapping Supabase Auth for Entra/Microsoft SSO later is an additive change
 * (new implementation of this interface) rather than a rewrite. See
 * docs/SSO_UPGRADE.md.
 */
export interface AuthAdapter {
  /**
   * Begin passwordless login: if `email` is on the active allowlist, email a
   * one-time code. Returns the same neutral result regardless of
   * allowlist membership so callers never reveal who is on the list.
   *
   * We use a typed code (not a clickable link) because corporate/school email
   * security (e.g. Microsoft Safe Links) pre-fetches links and
   * consumes one-time tokens before the user clicks. A code can't be "clicked".
   */
  sendLoginCode(email: string): Promise<{ ok: true }>;

  /**
   * Verify a one-time email code and establish a session. Returns ok:false with a
   * reason if the code is wrong/expired.
   */
  verifyCode(email: string, code: string): Promise<{ ok: boolean }>;

  /** Returns the authenticated member row, or null if not signed in / not a member. */
  getCurrentMember(): Promise<MemberRow | null>;

  /** End the current session. */
  signOut(): Promise<void>;
}
