import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth";
import {
  getComments,
  getMeetings,
  getMyVotes,
  getTopic,
  getTopicVoteBreakdown,
} from "@/lib/topics";
import type { TopicStatus } from "@/lib/db/types";
import { AddCommentForm } from "../AddCommentForm";
import { OutcomeForm } from "../OutcomeForm";
import { ResolveForm } from "../ResolveForm";
import { VoteControl } from "../VoteControl";
import {
  deleteComment,
  deleteTopic,
  setTopicMeeting,
  setTopicStatus,
  setTopicVoteOptions,
  setTopicVoting,
} from "../actions";

const STATUSES: TopicStatus[] = [
  "Raised",
  "Under discussion",
  "Taken to admin",
  "Resolved",
];

const STATUS_STYLE: Record<TopicStatus, string> = {
  Raised: "bg-[#F1F3F4] text-[#566]",
  "Under discussion": "bg-blue-100 text-blue-800",
  "Taken to admin": "bg-[#FBF6EE] text-[#B0792E] border border-[#F0E3CE]",
  Resolved: "bg-[#E7EDF1] text-[#023069]",
};

export default async function TopicDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const member = await requireMember();
  const isAdmin = member.role === "admin";

  const topic = await getTopic(id);
  if (!topic) notFound();

  const [comments, myVotes, breakdownMap, meetings] = await Promise.all([
    getComments(id),
    getMyVotes(member.id),
    getTopicVoteBreakdown(),
    getMeetings(),
  ]);
  const myChoice = myVotes.get(id) ?? null;
  const breakdown = breakdownMap.get(id) ?? {};
  const assignedMeeting = meetings.find((m) => m.id === topic.meeting_id) ?? null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <Link href="/topics" className="text-sm text-[#023069] hover:text-[#02214A]">
        ← All topics
      </Link>

      {/* Header */}
      <div className="flex items-start gap-4">
        <div className="w-32 flex-none sm:w-36">
          <VoteControl
            topicId={topic.id}
            options={topic.vote_options}
            myChoice={myChoice}
            breakdown={breakdown}
            votingOpen={topic.voting_open}
          />
        </div>
        <div className="flex-1">
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">{topic.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLE[topic.status]}`}>
              {topic.status}
            </span>
            {topic.category ? <span className="text-[#9AA2A6]">{topic.category}</span> : null}
            <span className="text-[#9AA2A6]">🗳 {topic.vote_count} voted</span>
            {assignedMeeting ? (
              <span className="rounded-full border border-[#F0E3CE] bg-[#FBF6EE] px-2 py-0.5 text-[#B0792E]">
                📋 {assignedMeeting.title}
                {assignedMeeting.meeting_date ? ` · ${assignedMeeting.meeting_date}` : ""}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {topic.description ? (
        <p className="whitespace-pre-wrap text-sm text-[#1E262C]">{topic.description}</p>
      ) : null}

      {/* Outcome (read-only to members) */}
      {topic.outcome ? (
        <div className="rounded-2xl border border-[#E5E9EB] border-l-4 border-l-[#023069] bg-[#E7EDF1] p-6">
          <h2 className="font-display text-sm font-semibold text-[#02214A]">Outcome from the reps</h2>
          <p className="mt-1 whitespace-pre-wrap text-sm text-[#02214A]">{topic.outcome}</p>
        </div>
      ) : null}

      {/* Admin lifecycle controls */}
      {isAdmin ? (
        <section className="flex flex-col gap-4 rounded-2xl border border-[#F0E3CE] bg-[#FBF6EE] p-6">
          <h2 className="font-display text-sm font-semibold text-[#B0792E]">Reps / admin controls</h2>

          <form action={setTopicVoting} className="flex items-center gap-2">
            <input type="hidden" name="topicId" value={topic.id} />
            <input type="hidden" name="open" value={topic.voting_open ? "false" : "true"} />
            <span className="text-xs text-[#B0792E]">
              Voting is {topic.voting_open ? "open" : "closed"}.
            </span>
            <button className="rounded-[10px] border border-[#D6DBDE] bg-white px-4 py-2 text-sm font-semibold text-[#023069] hover:bg-[#E7EDF1]">
              {topic.voting_open ? "Close voting" : "Reopen voting"}
            </button>
          </form>

          <form action={setTopicVoteOptions} className="flex items-end gap-2">
            <input type="hidden" name="topicId" value={topic.id} />
            <label className="flex-1 text-xs text-[#B0792E]">
              Vote options (comma-separated, 2–8)
              <input
                name="options"
                defaultValue={topic.vote_options.join(", ")}
                className="mt-1 block w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
                placeholder="Yes, Abstain, No"
              />
            </label>
            <button className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]">
              Save options
            </button>
          </form>

          <form action={setTopicStatus} className="flex items-end gap-2">
            <input type="hidden" name="topicId" value={topic.id} />
            <label className="text-xs text-[#B0792E]">
              Status
              <select
                name="status"
                defaultValue={topic.status}
                className="mt-1 block rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]">
              Update status
            </button>
          </form>

          <form action={setTopicMeeting} className="flex items-end gap-2">
            <input type="hidden" name="topicId" value={topic.id} />
            <label className="text-xs text-[#B0792E]">
              Assign to admin meeting
              <select
                name="meetingId"
                defaultValue={topic.meeting_id ?? ""}
                className="mt-1 block rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
              >
                <option value="">— none —</option>
                {meetings.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title}
                    {m.meeting_date ? ` (${m.meeting_date})` : ""}
                  </option>
                ))}
              </select>
            </label>
            <button className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]">
              Assign
            </button>
          </form>

          <div>
            <p className="mb-1 text-xs text-[#B0792E]">Outcome (visible to everyone)</p>
            <OutcomeForm topicId={topic.id} current={topic.outcome} />
          </div>

          <div className="rounded-lg border border-[#CFDFE6] bg-[#E7EDF1] p-3">
            <p className="mb-1 text-xs font-semibold text-[#02214A]">
              Resolve — mark as Resolved &amp; publish the outcome in one step
            </p>
            <ResolveForm topicId={topic.id} current={topic.outcome} />
          </div>

          <form action={deleteTopic}>
            <input type="hidden" name="id" value={topic.id} />
            <button className="text-xs text-[#C0392B] hover:text-[#a32f22]">Delete topic</button>
          </form>
        </section>
      ) : null}

      {/* Comments */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display font-semibold text-[#0E151B]">
          Comments ({comments.length})
        </h2>
        <AddCommentForm topicId={topic.id} />
        <ul className="flex flex-col gap-3">
          {comments.map((c) => (
            <li key={c.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
              <div className="flex items-center justify-between text-xs text-[#9AA2A6]">
                <span>Anonymous classmate</span>
                <span>{new Date(c.created_at).toLocaleString()}</span>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-[#1E262C]">{c.body}</p>
              {isAdmin ? (
                <form action={deleteComment} className="mt-2">
                  <input type="hidden" name="id" value={c.id} />
                  <input type="hidden" name="topicId" value={topic.id} />
                  <button className="text-xs text-[#C0392B] hover:text-[#a32f22]">
                    Delete (moderation)
                  </button>
                </form>
              ) : null}
            </li>
          ))}
          {comments.length === 0 ? (
            <li className="text-sm text-[#9AA2A6]">No comments yet.</li>
          ) : null}
        </ul>
      </section>
    </div>
  );
}
