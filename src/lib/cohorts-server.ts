import "server-only";

import { cache } from "react";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import type { CohortInfo } from "@/lib/cohort-scope";

/** Every cohort, in display order (members may read the list). */
export const getCohorts = cache(async (): Promise<CohortInfo[]> => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("cohorts")
    .select("id, code, name, badge")
    .order("sort_order", { ascending: true });
  return (data ?? []) as CohortInfo[];
});

/** The cohort with this id, if it exists. */
export async function getCohort(id: string): Promise<CohortInfo | null> {
  return (await getCohorts()).find((c) => c.id === id) ?? null;
}

/**
 * The first cohort (lowest sort_order): the one every row was backfilled to
 * when multi-cohort support was added, and the owner of the LMS env fallbacks.
 * Read with the service key so it also works without a signed-in member.
 */
export const getDefaultCohortId = cache(async (): Promise<string | null> => {
  try {
    const { data } = await createAdminClient()
      .from("cohorts")
      .select("id")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    return (data?.id as string | undefined) ?? null;
  } catch {
    return null;
  }
});
