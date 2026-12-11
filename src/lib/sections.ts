// Pure helpers for class sections (F1/F2). No IO, so node:test can load it.
//
// A member keeps one section for every live class in the year. The table still stores a row per (member, subject) so the
// switch flow is unchanged; the admin sets a member's section once and it is
// written to every switch-enabled subject, and copied onto a subject when it is
// switched on later.

export type SectionValue = "F1" | "F2";
export type YearSection = SectionValue | "mixed" | null;

export interface SectionRow {
  member_id: string;
  subject_id: string;
  section: SectionValue;
}

/**
 * A member's section for the year across the given subjects: the one section
 * if every row agrees, "mixed" if they differ, null if none is set.
 */
export function yearSection(rows: SectionRow[], memberId: string, subjectIds: string[]): YearSection {
  const wanted = new Set(subjectIds);
  const seen = new Set<SectionValue>();
  for (const r of rows) if (r.member_id === memberId && wanted.has(r.subject_id)) seen.add(r.section);
  if (seen.size === 0) return null;
  if (seen.size > 1) return "mixed";
  return [...seen][0];
}

/**
 * Rows to add when a subject is switched on: each member's most common section
 * (ties go to F1) for members with no row yet for that subject.
 */
export function sectionsToCopy(rows: SectionRow[], subjectId: string): SectionRow[] {
  const counts = new Map<string, { F1: number; F2: number }>();
  const already = new Set<string>();
  for (const r of rows) {
    if (r.subject_id === subjectId) {
      already.add(r.member_id);
      continue;
    }
    const c = counts.get(r.member_id) ?? { F1: 0, F2: 0 };
    c[r.section] += 1;
    counts.set(r.member_id, c);
  }
  const out: SectionRow[] = [];
  for (const [memberId, c] of counts) {
    if (already.has(memberId)) continue;
    out.push({ member_id: memberId, subject_id: subjectId, section: c.F2 > c.F1 ? "F2" : "F1" });
  }
  return out;
}

export type SectionFilter = "all" | SectionValue | "unset" | "mixed";

export function matchesSectionFilter(s: YearSection, f: SectionFilter): boolean {
  if (f === "all") return true;
  if (f === "unset") return s === null;
  return s === f;
}
