/**
 * Resource `kind` — the fixed tag that sub-groups a subject's materials in
 * `/resources` (POR §5.5, resolves Open Question #3). Deliberately a closed
 * vocabulary: no folders, no nesting, no free-text sections. Pure, no I/O, safe
 * to import from both server and client code.
 */

/** Every kind a resource can be filed under (shared by the forms, page, and actions). */
export const RESOURCE_KINDS = [
  "slides",
  "reading",
  "recording",
  "notes",
  "exam_prep",
  "other",
] as const;

export type ResourceKind = (typeof RESOURCE_KINDS)[number];

/** Fallback bucket for legacy rows (`kind` defaults to 'other') and unknown values. */
const FALLBACK_KIND: ResourceKind = "other";

/** Label + icon + canonical sort order, indexed by kind. Order matches RESOURCE_KINDS. */
const KIND_META: Record<ResourceKind, { label: string; icon: string; order: number }> =
  {
    slides: { label: "Slides", icon: "📊", order: 0 },
    reading: { label: "Reading", icon: "📖", order: 1 },
    recording: { label: "Recording", icon: "🎥", order: 2 },
    notes: { label: "Notes", icon: "📝", order: 3 },
    exam_prep: { label: "Exam prep", icon: "🎯", order: 4 },
    other: { label: "Other", icon: "📎", order: 5 },
  };

/** Narrow an arbitrary string to a known kind; anything else falls back to 'other'. */
export function normalizeResourceKind(kind: string | null | undefined): ResourceKind {
  return (RESOURCE_KINDS as readonly string[]).includes(kind as string)
    ? (kind as ResourceKind)
    : FALLBACK_KIND;
}

/**
 * Display metadata for a stored kind. Tolerates legacy/unknown/null values by
 * resolving them to the `other` bucket, so the grouping degrades gracefully to
 * today's flat list.
 */
export function resourceKindMeta(kind: string): { label: string; icon: string; order: number } {
  return { ...KIND_META[normalizeResourceKind(kind)] };
}

/** A kind bucket rendered inside a subject: never empty, input order preserved. */
export interface ResourceKindGroup<T> {
  kind: ResourceKind;
  label: string;
  icon: string;
  items: T[];
}

/**
 * Bucket resources by `kind` in canonical order. Empty groups are dropped,
 * within-group input order is preserved, and unknown/null kinds land in `other`.
 */
export function groupResourcesByKind<T extends { kind?: string | null }>(
  items: T[],
): ResourceKindGroup<T>[] {
  const byKind = new Map<ResourceKind, T[]>();
  for (const item of items ?? []) {
    const kind = normalizeResourceKind(item?.kind);
    const bucket = byKind.get(kind);
    if (bucket) bucket.push(item);
    else byKind.set(kind, [item]);
  }
  const groups: ResourceKindGroup<T>[] = [];
  for (const kind of RESOURCE_KINDS) {
    const bucket = byKind.get(kind);
    if (!bucket?.length) continue; // drop empty groups
    const { label, icon } = KIND_META[kind];
    groups.push({ kind, label, icon, items: bucket });
  }
  return groups;
}
