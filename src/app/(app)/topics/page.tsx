import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import {
  getMeetings,
  getMyVotes,
  getTopicsFeed,
  getTopicVoteBreakdown,
} from "@/lib/topics";
import type { AdminMeetingRow, TopicStatus } from "@/lib/db/types";
import { NominateForm } from "./NominateForm";
import { RepsGuide } from "./RepsGuide";
import { CreateMeetingForm } from "./CreateMeetingForm";
import { VoteControl } from "./VoteControl";
import { deleteMeeting } from "./actions";

export const metadata = { title: "Topics & voting" };

const STATUS_STYLE: Record<TopicStatus, string> = {
  Raised: "bg-[#F1F3F4] text-[#566]",
  "Under discussion": "bg-blue-100 text-blue-800",
  "Taken to admin": "bg-[#FBF6EE] text-[#B0792E] border border-[#F0E3CE]",
  Resolved: "bg-[#E7EDF1] text-[#023069]",
};

export default async function TopicsPage() {
  const member = await requirePageEnabled("/topics");
  const isAdmin = member.role === "admin";

  const [topics, myVotes, breakdown, meetings] = await Promise.all([
    getTopicsFeed(),
    getMyVotes(member.id),
    getTopicVoteBreakdown(),
    getMeetings(),
  ]);
  const meetingById = new Map<string, AdminMeetingRow>(meetings.map((m) => [m.id, m]));

  const rankedTopics = [...topics].sort(
    (a, b) =>
      b.vote_count - a.vote_count ||
      new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Topics &amp; voting</h1>
          <p className="mt-1 max-w-2xl text-sm text-[#5A656B]">
            Nominate topics for the class reps to raise with administration, and
            vote on the ones that matter — Yes, Abstain, or No (reps can tailor the
            options per topic). Nominations &amp; comments are pseudonymous.
          </p>
        </div>
        <NominateForm />
      </div>

      <RepsGuide />

      {/* How it works */}
      <details className="rounded-2xl border border-[#E5E9EB] bg-[#E7EDF1] p-4 text-sm text-[#5A656B]">
        <summary className="cursor-pointer font-semibold text-[#1E262C]">How this works</summary>
        <ol className="mt-3 list-decimal space-y-1.5 pl-5">
          <li><strong>Anyone nominates a topic</strong> (pseudonymously) and it&apos;s open for votes straight away.</li>
          <li><strong>Everyone votes</strong> — Yes, Abstain, or No — on the topics they care about. Tap your choice again to withdraw it. Topics sort by how many people weighed in.</li>
          <li><strong>Reps assign topics to an admin meeting</strong> (📋 badge) and take them to administration.</li>
          <li><strong>Reps resolve a topic</strong> with a written outcome everyone can read — which also closes voting on it.</li>
        </ol>
        <p className="mt-3 text-xs text-[#9AA2A6]">
          Admins can edit the vote options and close voting on any individual topic at any time (e.g. once it&apos;s been actioned).
        </p>
      </details>

      {/* Admin meetings */}
      {isAdmin ? (
        <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-display font-semibold text-[#0E151B]">Admin meetings</h2>
            <CreateMeetingForm />
          </div>
          <p className="mb-2 text-xs text-[#9AA2A6]">
            Track your periodic meetings with the program office, then assign topics to a
            meeting from each topic&apos;s page.
          </p>
          <ul className="divide-y divide-[#EEF1F2]">
            {meetings.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span className="text-[#1E262C]">
                  {m.title}
                  {m.meeting_date ? <span className="text-[#9AA2A6]"> · {m.meeting_date}</span> : null}
                </span>
                <form action={deleteMeeting}>
                  <input type="hidden" name="id" value={m.id} />
                  <button className="text-xs text-[#C0392B] hover:text-[#a32f22]">Delete</button>
                </form>
              </li>
            ))}
            {meetings.length === 0 ? (
              <li className="py-2 text-[#9AA2A6]">No meetings yet.</li>
            ) : null}
          </ul>
        </section>
      ) : null}

      {/* Topics */}
      {rankedTopics.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          No topics yet. Be the first to nominate one.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rankedTopics.map((t) => (
            <li
              key={t.id}
              className="flex items-start gap-4 rounded-2xl border border-[#E5E9EB] bg-white p-6"
            >
              <div className="w-32 flex-none sm:w-36">
                <VoteControl
                  topicId={t.id}
                  options={t.vote_options}
                  myChoice={myVotes.get(t.id) ?? null}
                  breakdown={breakdown.get(t.id) ?? {}}
                  votingOpen={t.voting_open}
                />
              </div>

              <div className="flex-1">
                <Link href={`/topics/${t.id}`} className="font-display font-semibold text-[#0E151B] hover:text-[#023069] hover:underline">
                  {t.title}
                </Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                  <span className={`rounded-full px-2 py-0.5 ${STATUS_STYLE[t.status]}`}>
                    {t.status}
                  </span>
                  {t.category ? <span className="text-[#9AA2A6]">{t.category}</span> : null}
                  {t.meeting_id && meetingById.has(t.meeting_id) ? (
                    <span className="rounded-full border border-[#F0E3CE] bg-[#FBF6EE] px-2 py-0.5 text-[#B0792E]">
                      📋 {meetingById.get(t.meeting_id)!.title}
                    </span>
                  ) : null}
                  <span className="text-[#9AA2A6]">🗳 {t.vote_count}</span>
                  <span className="text-[#9AA2A6]">💬 {t.comment_count}</span>
                </div>
                {t.description ? (
                  <p className="mt-2 line-clamp-2 text-sm text-[#5A656B]">{t.description}</p>
                ) : null}
                {t.outcome ? (
                  <p className="mt-2 rounded-lg bg-[#E7EDF1] px-3 py-2 text-sm text-[#02214A]">
                    <span className="font-semibold">Outcome:</span> {t.outcome}
                  </p>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
