import type { AllowlistRow, MemberRow } from "@/lib/db/types";

// ---------------------------------------------------------------------------
// Pure view logic for the admin lists. Kept free of React/Next/Supabase so it
// can be unit-tested directly (see allowlist-view.test.ts).
// ---------------------------------------------------------------------------

/** Only the allowlist columns the admin page fetches + renders. */
export type AllowlistViewRow = Pick<
  AllowlistRow,
  "email" | "role" | "status" | "created_at"
> & {
  /** The cohort's badge, e.g. "SOUTH 27" (optional for older callers). */
  cohort?: string;
};

export type AllowlistSortKey = "email" | "cohort" | "role" | "status" | "created_at";
export type SortDir = "asc" | "desc";

/**
 * Filter (by email/role/status substring) then sort the allowlist for display.
 * Sorting is a stable, locale-aware string compare on the chosen column; for
 * `created_at` the ISO timestamps sort chronologically as plain strings.
 */
export function selectAllowlistRows(
  rows: AllowlistViewRow[],
  opts: { query: string; sortKey: AllowlistSortKey; sortDir: SortDir; cohort?: string },
): AllowlistViewRow[] {
  const q = opts.query.trim().toLowerCase();
  const inCohort = opts.cohort ? rows.filter((r) => r.cohort === opts.cohort) : rows;
  const filtered = q
    ? inCohort.filter(
        (r) =>
          r.email.toLowerCase().includes(q) ||
          r.role.toLowerCase().includes(q) ||
          r.status.toLowerCase().includes(q) ||
          (r.cohort ?? "").toLowerCase().includes(q),
      )
    : inCohort;

  const sorted = [...filtered].sort((a, b) =>
    String(a[opts.sortKey] ?? "").localeCompare(String(b[opts.sortKey] ?? "")),
  );
  if (opts.sortDir === "desc") sorted.reverse();
  return sorted;
}

/** A member row plus its auth `last_sign_in_at` (null = never signed in). */
export type MemberWithSignIn = Pick<
  MemberRow,
  "id" | "email" | "name" | "role" | "created_at" | "archived_at"
> & { lastSignInAt: string | null };

/**
 * Keep only members who have actually signed in.
 *
 * A `members` row exists from the moment an `auth.users` row does, and
 * `inviteUserByEmail` creates that row at invite time — before the person ever
 * logs in. A non-null `last_sign_in_at` is the only reliable "has logged in"
 * signal, so invited-but-never-logged-in people are filtered out here.
 */
export function selectSignedInMembers<T extends { lastSignInAt: string | null }>(
  members: T[],
): T[] {
  return members.filter((m) => m.lastSignInAt !== null);
}
