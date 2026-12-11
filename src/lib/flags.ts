import "server-only";

import { redirect } from "next/navigation";
import { getCurrentMember, requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { isPageVisible, type PageFlags } from "@/lib/pages";
import type { MemberRow } from "@/lib/db/types";

/**
 * Current page-visibility flags as { href: enabled }. Missing keys default to
 * visible (handled by isPageVisible). Members may read flags (RLS), so the
 * request-scoped client is enough.
 */
export async function getPageFlags(): Promise<PageFlags> {
  const supabase = await createClient();
  // Flags are per cohort. Filter explicitly: the owner can read every cohort's.
  const member = await getCurrentMember();
  if (!member) return {};
  const { data } = await supabase
    .from("feature_flags")
    .select("key, enabled")
    .eq("cohort_id", member.cohort_id);
  const flags: PageFlags = {};
  for (const row of data ?? []) flags[row.key as string] = row.enabled as boolean;
  return flags;
}

/**
 * Page-level guard: require a signed-in member AND that this page is visible to
 * them (admins bypass). Redirects members to the dashboard if the page is off.
 * Returns the member so callers can use it like requireMember().
 */
export async function requirePageEnabled(href: string): Promise<MemberRow> {
  const member = await requireMember();
  if (member.role === "admin") return member;
  const flags = await getPageFlags();
  if (!isPageVisible(href, false, flags)) {
    redirect("/dashboard");
  }
  return member;
}
