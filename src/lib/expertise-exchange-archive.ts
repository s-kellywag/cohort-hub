/**
 * Pure helpers for the v4 Phase C archive affordance (POR §5.4, §8). Kept out of
 * `expertise-exchange.ts` so the archive shelf can be unit-tested without
 * touching the scheduling core.
 */

/** The archive flag is the only thing these splitters read off a topic. */
export type ArchivableTopic = { archived: boolean };

/**
 * Split topics into the live list and the archived shelf. Archived topics leave
 * the main lists entirely (POR §8: "archived hidden in a shelf") — order within
 * each bucket is preserved so the caller's sort still holds.
 */
export function splitArchived<T extends ArchivableTopic>(
  topics: readonly T[],
): { live: T[]; archived: T[] } {
  const live: T[] = [];
  const archived: T[] = [];
  for (const t of topics ?? []) (t.archived ? archived : live).push(t);
  return { live, archived };
}
