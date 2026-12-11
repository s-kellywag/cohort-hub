// Pure helpers for the multi-cohort build (docs/proposals/MULTI_COHORT.md).
// No server-only imports: used by server code, client components and tests.

export type WhatsappScope = "own" | "all" | "chosen";

export interface CohortInfo {
  id: string;
  code: string;
  name: string;
  badge: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Read the WhatsApp sharing choice from a form: "own"
 * cohort (default), "all" cohorts, or "chosen" cohorts. Chosen ids are kept
 * only if they are real cohorts and not the member's own (own always sees it).
 * "chosen" with nothing ticked falls back to "own".
 */
export function parseWhatsappScope(
  scopeRaw: unknown,
  chosenRaw: unknown[],
  ownCohortId: string,
  knownCohortIds: readonly string[],
): { scope: WhatsappScope; cohorts: string[] } {
  const scope: WhatsappScope =
    scopeRaw === "all" || scopeRaw === "chosen" ? scopeRaw : "own";
  if (scope !== "chosen") return { scope, cohorts: [] };
  const known = new Set(knownCohortIds);
  const cohorts = [
    ...new Set(
      chosenRaw
        .map((v) => String(v ?? ""))
        .filter((id) => UUID_RE.test(id) && known.has(id) && id !== ownCohortId),
    ),
  ];
  return cohorts.length ? { scope, cohorts } : { scope: "own", cohorts: [] };
}

/**
 * Where a new item goes when an admin may choose "whole program": the
 * checkbox value "all" means null (every cohort); anything else is the
 * author's own cohort. Members never get the choice.
 */
export function postCohort(
  audienceRaw: unknown,
  ownCohortId: string,
  canPostProgramWide: boolean,
): string | null {
  return canPostProgramWide && audienceRaw === "all" ? null : ownCohortId;
}

/** Short label for an item's audience. */
export function audienceLabel(cohortId: string | null, cohorts: readonly CohortInfo[]): string {
  if (cohortId === null) return "All cohorts";
  return cohorts.find((c) => c.id === cohortId)?.badge ?? "Cohort";
}
