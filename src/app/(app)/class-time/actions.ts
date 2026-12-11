"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { parseHHMM } from "./aggregate";

export type PollState = { ok?: boolean; message?: string };

const HHMM = /^\d{2}:\d{2}$/;

/**
 * Submit (or update) a member's response to a class-time poll: either "current
 * time is fine" or an availability window in their local time.
 */
export async function submitResponse(
  _prev: PollState,
  formData: FormData,
): Promise<PollState> {
  const member = await requireMember();
  const pollId = String(formData.get("poll_id") ?? "");
  const choice = String(formData.get("choice") ?? ""); // "current" | "suggest"
  if (!pollId) return { ok: false, message: "Missing poll." };

  const supabase = await createClient();
  const { data: poll } = await supabase
    .from("timeslot_polls")
    .select("is_open, duration_min")
    .eq("id", pollId)
    .maybeSingle();
  if (!poll) return { ok: false, message: "That poll no longer exists." };
  if (!poll.is_open) return { ok: false, message: "This poll is closed." };

  // Optional free-text comment, capped at 300 chars (both options).
  const comment = String(formData.get("comment") ?? "").trim().slice(0, 300) || null;

  let row: {
    poll_id: string;
    member_id: string;
    current_ok: boolean;
    avail_start: string | null;
    avail_end: string | null;
    avail_tz: string | null;
    comment: string | null;
    updated_at: string;
  };

  if (choice === "current") {
    row = {
      poll_id: pollId,
      member_id: member.id,
      current_ok: true,
      avail_start: null,
      avail_end: null,
      avail_tz: null,
      comment,
      updated_at: new Date().toISOString(),
    };
  } else if (choice === "suggest") {
    if (!member.timezone) {
      return {
        ok: false,
        message: "Set your timezone on your profile first so we can place your window correctly.",
      };
    }
    const start = String(formData.get("avail_start") ?? "");
    const end = String(formData.get("avail_end") ?? "");
    if (!HHMM.test(start) || !HHMM.test(end)) {
      return { ok: false, message: "Enter a start and end time." };
    }
    if (parseHHMM(end) - parseHHMM(start) < poll.duration_min) {
      return {
        ok: false,
        message: `Your window needs to be at least ${poll.duration_min / 60} hours to fit the class.`,
      };
    }
    row = {
      poll_id: pollId,
      member_id: member.id,
      current_ok: false,
      avail_start: start,
      avail_end: end,
      avail_tz: member.timezone,
      comment,
      updated_at: new Date().toISOString(),
    };
  } else {
    return { ok: false, message: "Choose an option." };
  }

  const { error } = await supabase
    .from("timeslot_responses")
    .upsert(row, { onConflict: "poll_id,member_id" });
  if (error) return { ok: false, message: "Couldn't save your response — try again." };

  revalidatePath("/class-time");
  return { ok: true, message: "Thanks — your response is saved." };
}

/** Admin: open or close a poll. */
export async function setPollOpen(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const open = formData.get("open") === "true";
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("timeslot_polls").update({ is_open: open }).eq("id", id);
  revalidatePath("/class-time");
  revalidatePath("/admin");
}

/** Admin: set or clear a poll's response due date (YYYY-MM-DD). */
export async function setPollDue(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const due = String(formData.get("response_due") ?? "").trim();
  if (!id) return;
  const supabase = await createClient();
  await supabase
    .from("timeslot_polls")
    .update({ response_due: due || null })
    .eq("id", id);
  revalidatePath("/class-time");
  revalidatePath("/admin");
}

/** Admin: delete ALL responses for a poll (reset, e.g. after testing). */
export async function clearPollResponses(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  // The service key skips access rules: first prove this admin may see the
  // poll (the access rules return only their own cohort's polls).
  const supabase = await createClient();
  const { data: poll } = await supabase.from("timeslot_polls").select("id").eq("id", id).maybeSingle();
  if (!poll) return;
  // Service role: timeslot_responses has no DELETE RLS policy (responses are
  // member-owned), so an admin reset must go through the admin client.
  const admin = createAdminClient();
  await admin.from("timeslot_responses").delete().eq("poll_id", id);
  revalidatePath("/class-time");
  revalidatePath("/admin");
}
