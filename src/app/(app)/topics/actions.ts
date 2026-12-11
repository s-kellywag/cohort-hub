"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { notifyAllMembers, notifyVoters } from "@/lib/topics";
import { decideVote, voteErrorMessage } from "./vote-logic";

export type FormState = { ok?: boolean; message?: string };

const NominateSchema = z.object({
  title: z.string().trim().min(4, { error: "Give your topic a clear title." }).max(160),
  description: z.string().trim().max(4000).optional(),
  category: z.string().trim().max(60).optional(),
});

/** Nominate a topic. Authorship is recorded but never shown to members. Votable immediately. */
export async function nominateTopic(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const member = await requireMember();
  const parsed = NominateSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    category: formData.get("category") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  // No .select() — members can't read the base topics table (pseudonymity).
  const { error } = await supabase.from("topics").insert({
    title: parsed.data.title,
    description: parsed.data.description ?? null,
    category: parsed.data.category ?? null,
    created_by: member.id,
    cohort_id: member.cohort_id,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  await notifyAllMembers(
    member.cohort_id,
    "topic_new",
    `New topic nominated: "${parsed.data.title}"`,
    "/topics",
  );
  revalidatePath("/topics");
  revalidatePath("/dashboard");
  return { ok: true, message: "Topic nominated. Thanks for raising it!" };
}

/**
 * Cast / change / withdraw a vote on a topic. A member has ONE choice per topic
 * (e.g. Yes / Abstain / No). Tapping the option you already picked withdraws it;
 * tapping a different option switches your vote. Voting must be open (enforced by
 * the DB trigger on insert, update, and delete).
 */
export type VoteResult = { ok: boolean; message?: string };

export async function castVote(
  _prev: VoteResult,
  formData: FormData,
): Promise<VoteResult> {
  const member = await requireMember();
  const topicId = String(formData.get("topicId") ?? "");
  const choice = String(formData.get("choice") ?? "").trim();
  if (!topicId || !choice) return { ok: false, message: "Something went wrong." };

  const supabase = await createClient();
  // Scope to THIS member's vote — admins can read all votes via RLS.
  const { data: existing } = await supabase
    .from("votes")
    .select("topic_id, choice")
    .eq("topic_id", topicId)
    .eq("member_id", member.id)
    .maybeSingle();

  let error;
  const decision = decideVote(existing, choice);
  if (decision === "withdraw") {
    // Same option tapped again → withdraw the vote.
    ({ error } = await supabase
      .from("votes")
      .delete()
      .eq("topic_id", topicId)
      .eq("member_id", member.id));
  } else if (decision === "switch") {
    // Switch to a different option.
    ({ error } = await supabase
      .from("votes")
      .update({ choice })
      .eq("topic_id", topicId)
      .eq("member_id", member.id));
  } else {
    // First vote on this topic.
    ({ error } = await supabase
      .from("votes")
      .insert({ topic_id: topicId, member_id: member.id, choice }));
  }

  if (error) {
    console.error("[vote] cast failed:", error.message);
    return {
      ok: false,
      message: voteErrorMessage(error.message),
    };
  }
  revalidatePath("/topics");
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/dashboard");
  return { ok: true };
}

/** Admin: set the per-topic vote options (e.g. "Yes, Abstain, No"). Needs ≥2. */
export async function setTopicVoteOptions(formData: FormData): Promise<void> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const raw = String(formData.get("options") ?? "");
  if (!topicId) return;

  const options = [
    ...new Set(
      raw
        .split(/[\n,]+/)
        .map((o) => o.trim())
        .filter(Boolean),
    ),
  ].slice(0, 8);
  if (options.length < 2) return; // a vote needs at least two options

  const supabase = await createClient();
  await supabase.from("topics").update({ vote_options: options }).eq("id", topicId);
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/topics");
}

const CommentSchema = z.object({
  topicId: z.string().uuid(),
  body: z.string().trim().min(1, { error: "Write something first." }).max(2000),
});

/** Add a pseudonymous comment to a topic. */
export async function addComment(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const member = await requireMember();
  const parsed = CommentSchema.safeParse({
    topicId: formData.get("topicId"),
    body: formData.get("body"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("comments").insert({
    topic_id: parsed.data.topicId,
    member_id: member.id,
    body: parsed.data.body,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath(`/topics/${parsed.data.topicId}`);
  return { ok: true, message: "Comment added." };
}

export async function deleteComment(formData: FormData): Promise<void> {
  await requireMember();
  const id = String(formData.get("id") ?? "");
  const topicId = String(formData.get("topicId") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("comments").delete().eq("id", id);
  revalidatePath(`/topics/${topicId}`);
}

// --- admin lifecycle -------------------------------------------------------

const STATUSES = ["Raised", "Under discussion", "Taken to admin", "Resolved"] as const;

export async function setTopicStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!topicId || !STATUSES.includes(status as (typeof STATUSES)[number])) return;

  const supabase = await createClient();
  const { data: topic } = await supabase
    .from("topics")
    .update({ status })
    .eq("id", topicId)
    .select("title")
    .maybeSingle();

  await notifyVoters(
    topicId,
    "topic_status",
    `A topic you voted on is now "${status}": ${topic?.title ?? ""}`.trim(),
    `/topics/${topicId}`,
  );
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/topics");
}

export async function setTopicOutcome(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const outcome = String(formData.get("outcome") ?? "").trim();
  if (!topicId) return { ok: false, message: "Missing topic." };

  const supabase = await createClient();
  const { error } = await supabase
    .from("topics")
    .update({ outcome: outcome || null })
    .eq("id", topicId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  await notifyVoters(
    topicId,
    "topic_outcome",
    "An outcome was posted on a topic you voted on.",
    `/topics/${topicId}`,
  );
  revalidatePath(`/topics/${topicId}`);
  return { ok: true, message: "Outcome saved and voters notified." };
}

/** Open or close voting on an individual topic (admin). */
export async function setTopicVoting(formData: FormData): Promise<void> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const open = formData.get("open") === "true";
  if (!topicId) return;
  const supabase = await createClient();
  await supabase.from("topics").update({ voting_open: open }).eq("id", topicId);
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/topics");
}

export async function deleteTopic(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("topics").delete().eq("id", id);
  revalidatePath("/topics");
}

// --- admin meetings --------------------------------------------------------

export async function createMeeting(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const title = String(formData.get("title") ?? "").trim();
  const date = String(formData.get("meeting_date") ?? "").trim();
  if (title.length < 2) return { ok: false, message: "Name the meeting." };

  const supabase = await createClient();
  const { error } = await supabase.from("admin_meetings").insert({
    title,
    meeting_date: date || null,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/topics");
  return { ok: true, message: "Meeting created." };
}

export async function deleteMeeting(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("admin_meetings").delete().eq("id", id);
  revalidatePath("/topics");
}

/** Assign (or unassign) a topic to an admin meeting. */
export async function setTopicMeeting(formData: FormData): Promise<void> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const meetingId = String(formData.get("meetingId") ?? "");
  if (!topicId) return;
  const supabase = await createClient();
  await supabase
    .from("topics")
    .update({ meeting_id: meetingId || null })
    .eq("id", topicId);
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/topics");
}

/**
 * Resolve a topic: set status → Resolved, record the resolution, and close
 * voting — all in one step.
 */
export async function resolveTopic(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireAdmin();
  const topicId = String(formData.get("topicId") ?? "");
  const outcome = String(formData.get("outcome") ?? "").trim();
  if (!topicId) return { ok: false, message: "Missing topic." };
  if (outcome.length < 2) {
    return { ok: false, message: "Write the resolution before resolving." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("topics")
    .update({ status: "Resolved", outcome, voting_open: false })
    .eq("id", topicId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  await notifyVoters(
    topicId,
    "topic_resolved",
    "A topic you voted on has been resolved — see the outcome.",
    `/topics/${topicId}`,
  );
  revalidatePath(`/topics/${topicId}`);
  revalidatePath("/topics");
  return { ok: true, message: "Resolved and voters notified." };
}
