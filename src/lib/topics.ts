import "server-only";

import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import type {
  CommentFeedRow,
  AdminMeetingRow,
  NotificationRow,
  TopicFeedRow,
  VoteRow,
} from "@/lib/db/types";

/** Admin meetings (periodic reps↔admin meetings). */
export async function getMeetings(): Promise<AdminMeetingRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("admin_meetings")
    .select("id, title, meeting_date, notes, created_at")
    .order("meeting_date", { ascending: false, nullsFirst: false });
  return (data ?? []) as AdminMeetingRow[];
}

/** Vote counts per topic (aggregate; individual votes stay private). */
export async function getTopicVoteCounts(): Promise<Map<string, number>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("topic_vote_counts")
    .select("topic_id, votes");
  if (error) {
    console.error(
      `[topics] vote-counts query failed (are all migrations applied?): ${error.message}`,
    );
  }
  const counts = new Map<string, number>();
  for (const r of (data ?? []) as { topic_id: string; votes: number }[]) {
    counts.set(r.topic_id, r.votes);
  }
  return counts;
}

/**
 * Per-(topic, choice) tallies, e.g. { topicId → { Yes: 4, Abstain: 1, No: 2 } }.
 * Aggregate only — who voted which way stays private.
 */
export async function getTopicVoteBreakdown(): Promise<Map<string, Record<string, number>>> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("topic_vote_breakdown")
    .select("topic_id, choice, votes");
  if (error) {
    console.error(
      `[topics] vote-breakdown query failed (are all migrations applied?): ${error.message}`,
    );
  }
  const map = new Map<string, Record<string, number>>();
  for (const r of (data ?? []) as { topic_id: string; choice: string; votes: number }[]) {
    const row = map.get(r.topic_id) ?? {};
    row[r.choice] = r.votes;
    map.set(r.topic_id, row);
  }
  return map;
}

/** Topic feed (pseudonymous — no author), all topics. */
export async function getTopicsFeed(): Promise<TopicFeedRow[]> {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("topics_feed")
    .select("id, title, description, category, status, outcome, meeting_id, voting_open, vote_options, created_at, vote_count, comment_count")
    .order("vote_count", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    console.error(
      `[topics] feed query failed (are all migrations applied?): ${error.message}`,
    );
  }
  return (data ?? []) as TopicFeedRow[];
}

export async function getTopic(id: string): Promise<TopicFeedRow | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("topics_feed")
    .select("id, title, description, category, status, outcome, meeting_id, voting_open, vote_options, created_at, vote_count, comment_count")
    .eq("id", id)
    .maybeSingle();
  return (data as TopicFeedRow | null) ?? null;
}

export async function getComments(topicId: string): Promise<CommentFeedRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("comments_feed")
    .select("id, topic_id, body, created_at")
    .eq("topic_id", topicId)
    .order("created_at", { ascending: true });
  return (data ?? []) as CommentFeedRow[];
}

/** Map of topicId → the current member's chosen option (e.g. "Yes"). */
export async function getMyVotes(memberId: string): Promise<Map<string, string>> {
  const supabase = await createClient();
  // Filter by member_id explicitly: admins can read ALL votes via RLS.
  const { data } = await supabase
    .from("votes")
    .select("topic_id, member_id, choice, created_at")
    .eq("member_id", memberId);
  const map = new Map<string, string>();
  for (const v of (data ?? []) as VoteRow[]) map.set(v.topic_id, v.choice);
  return map;
}

// --- notifications ---------------------------------------------------------

export async function getMyNotifications(): Promise<NotificationRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select("id, member_id, type, body, link, read_at, created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  return (data ?? []) as NotificationRow[];
}

export async function getUnreadCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

/**
 * Fan out a notification to every active member of one cohort, or of the
 * whole program when `cohortId` is null. Uses the service role because it
 * writes rows owned by other members (system-generated). Server-side only.
 */
export async function notifyAllMembers(
  cohortId: string | null,
  type: string,
  body: string,
  link?: string,
): Promise<void> {
  const admin = createAdminClient();
  let q = admin.from("members").select("id").is("archived_at", null);
  if (cohortId !== null) q = q.eq("cohort_id", cohortId);
  const { data: members } = await q;
  const rows = (members ?? []).map((m: { id: string }) => ({
    member_id: m.id,
    type,
    body,
    link: link ?? null,
  }));
  if (rows.length) await admin.from("notifications").insert(rows);
}

/** Notify everyone who voted on a topic (e.g. on a status change). */
export async function notifyVoters(
  topicId: string,
  type: string,
  body: string,
  link?: string,
): Promise<void> {
  const admin = createAdminClient();
  const { data: voters } = await admin
    .from("votes")
    .select("member_id")
    .eq("topic_id", topicId);
  const ids = [...new Set((voters ?? []).map((v: { member_id: string }) => v.member_id))];
  const rows = ids.map((member_id) => ({ member_id, type, body, link: link ?? null }));
  if (rows.length) await admin.from("notifications").insert(rows);
}
