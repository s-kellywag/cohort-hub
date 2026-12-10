import "server-only";

import { redirect } from "next/navigation";
import { getCurrentMember } from "./supabase";
import type { MemberRow } from "@/lib/db/types";

export { auth, getCurrentMember } from "./supabase";
export type { AuthAdapter } from "./types";

/**
 * Data Access Layer guards. These are the server-side authorization gates —
 * never rely on hidden UI alone (brief §4.3). Call them in Server Components,
 * Server Actions, and Route Handlers before doing protected work.
 */

/** Require a signed-in cohort member, else redirect to login. Returns the member. */
export async function requireMember(): Promise<MemberRow> {
  const member = await getCurrentMember();
  if (!member || member.archived_at) {
    redirect("/login");
  }
  return member;
}

/** Require an admin (owner or rep), else redirect. Returns the member. */
export async function requireAdmin(): Promise<MemberRow> {
  const member = await requireMember();
  if (member.role !== "admin") {
    redirect("/dashboard");
  }
  return member;
}
