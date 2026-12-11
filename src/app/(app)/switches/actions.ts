"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { getSwitchAnchor } from "@/lib/config";
import {
  canRequestSwitch,
  oppositeSection,
  switchDeadlineMs,
  type Section,
} from "./policy";

export type SwitchState = { ok?: boolean; message?: string };

const ACTIVE = ["pending", "approved"] as const;

/** Request to switch this class day to the other timeslot. */
export async function createSwitchRequest(
  _prev: SwitchState,
  formData: FormData,
): Promise<SwitchState> {
  const member = await requireMember();
  const classDayId = String(formData.get("class_day_id") ?? "");
  if (!classDayId) return { ok: false, message: "Missing class." };

  const admin = createAdminClient();

  const { data: classDay } = await admin
    .from("class_days")
    .select("id, subject_id, date, earlier_cap, later_cap")
    .eq("id", classDayId)
    .maybeSingle();
  if (!classDay) return { ok: false, message: "That class no longer exists." };

  const [{ data: subject }, { data: sectionRow }] = await Promise.all([
    admin
      .from("subjects")
      .select("switch_enabled, switches_per_student, cohort_id")
      .eq("id", classDay.subject_id)
      .maybeSingle(),
    admin
      .from("member_sections")
      .select("section")
      .eq("member_id", member.id)
      .eq("subject_id", classDay.subject_id)
      .maybeSingle(),
  ]);

  // The service key skips access rules: only classes of the member's own cohort.
  if (!subject || subject.cohort_id !== member.cohort_id) {
    return { ok: false, message: "That class no longer exists." };
  }
  if (!sectionRow) {
    return { ok: false, message: "You don't have a section assigned for this subject." };
  }
  const fromSection = sectionRow.section as Section;
  const toSection = oppositeSection(fromSection);

  // Allowance: active requests by me across this subject's class days.
  const { data: subjectDays } = await admin
    .from("class_days")
    .select("id")
    .eq("subject_id", classDay.subject_id);
  const subjectDayIds = (subjectDays ?? []).map((d) => d.id as string);
  const { count: usedCount } = await admin
    .from("switch_requests")
    .select("id", { count: "exact", head: true })
    .eq("member_id", member.id)
    .in("class_day_id", subjectDayIds.length ? subjectDayIds : [classDayId])
    .in("status", ACTIVE as unknown as string[]);
  const allowanceLeft = (subject?.switches_per_student ?? 0) - (usedCount ?? 0);

  // Capacity: active requests INTO the target slot for this class day.
  const cap = toSection === "F1" ? classDay.earlier_cap : classDay.later_cap;
  const { count: targetCount } = await admin
    .from("switch_requests")
    .select("id", { count: "exact", head: true })
    .eq("class_day_id", classDayId)
    .eq("to_section", toSection)
    .in("status", ACTIVE as unknown as string[]);
  const capacityLeft = (cap ?? 0) - (targetCount ?? 0);

  const anchor = await getSwitchAnchor();
  const verdict = canRequestSwitch({
    switchEnabled: Boolean(subject?.switch_enabled),
    nowMs: Date.now(),
    deadlineMs: switchDeadlineMs(classDay.date, anchor.time, anchor.tz),
    allowanceLeft,
    capacityLeft,
  });
  if (!verdict.ok) return { ok: false, message: verdict.reason };

  // Insert as the member (RLS attributes + the partial unique index dedupes).
  const supabase = await createClient();
  const { error } = await supabase.from("switch_requests").insert({
    member_id: member.id,
    class_day_id: classDayId,
    from_section: fromSection,
    to_section: toSection,
  });
  if (error) {
    if (error.code === "23505") {
      return { ok: false, message: "You already have a request for this class." };
    }
    return { ok: false, message: `Failed: ${error.message}` };
  }

  revalidatePath("/switches");
  return { ok: true, message: "Switch requested — pending admin approval." };
}

/** Cancel a pending request (RLS + guard trigger ensure it's the member's own pending one). */
export async function cancelSwitchRequest(formData: FormData): Promise<void> {
  const member = await requireMember();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase
    .from("switch_requests")
    .update({ status: "cancelled" })
    .eq("id", id)
    .eq("member_id", member.id)
    .eq("status", "pending");
  revalidatePath("/switches");
}
