import type { CohortMemberRow, MemberRow } from "@/lib/db/types";

/** Best available display name; falls back to the email local-part. */
export function displayName(
  member: Pick<MemberRow, "name" | "email"> | CohortMemberRow,
  email?: string,
): string {
  if (member.name && member.name.trim()) return member.name.trim();
  const e = "email" in member ? member.email : email;
  if (e) return e.split("@")[0];
  return "Someone";
}

/** Build an id → display name map from cohort_members rows. */
export function nameMap(rows: CohortMemberRow[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of rows) m.set(r.id, displayName(r));
  return m;
}
