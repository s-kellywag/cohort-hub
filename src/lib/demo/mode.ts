/**
 * DEMO_MODE=1 runs the whole app against an in-memory demo cohort instead of
 * Supabase: no database, no email, no network. For local tours, screenshots
 * and UI work only. Never set it on a real deployment.
 */
export function isDemoMode(): boolean {
  const v = (process.env.DEMO_MODE ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

/** Cookie that holds the signed-in demo member's id. */
export const DEMO_SESSION_COOKIE = "cc_demo_member";
