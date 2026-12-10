import { createClient } from "@/lib/db/server";
import type { Section, TimeslotPollRow, TimeslotResponseRow } from "@/lib/db/types";
import {
  aggregate,
  type PollConfig,
  type PollResponse,
  type PollSummary,
} from "../class-time/aggregate";
import { outlookList } from "../class-time/outlook";
import { clearPollResponses, setPollDue, setPollOpen } from "../class-time/actions";
import { CollapsibleSection } from "./CollapsibleSection";
import { CopyPollSummary } from "./CopyPollSummary";

const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";
const inputCls =
  "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-xs text-[#0E151B] outline-none focus:border-[#023069]";

type Person = { id: string; name: string | null; email: string };

function toConfig(p: TimeslotPollRow): PollConfig {
  return {
    tz: p.tz,
    currentStart: p.current_start,
    durationMin: p.duration_min,
    shiftMin: p.shift_min,
    stepMin: p.step_min,
  };
}

function summaryText(poll: TimeslotPollRow, s: PollSummary): string {
  const ranked = [...s.candidates].sort((a, b) => b.accepts - a.accepts);
  return [
    poll.title,
    `${s.total} responses · ${s.currentOkCount} say the current time is fine`,
    "",
    `Candidate ${poll.tz} windows by how many can attend:`,
    ...ranked.map(
      (c) =>
        `  ${c.label}  —  ${c.accepts}/${s.total}` +
        `${c.isCurrent ? "  (current)" : ""}${s.recommended && c.startMin === s.recommended.startMin ? "  ★ recommended" : ""}`,
    ),
    "",
    s.recommended
      ? `Recommended: ${s.recommended.label} ${poll.tz} (works for ${s.recommended.accepts}/${s.total})`
      : "No responses yet.",
  ].join("\n");
}

export async function ClassTimeAdmin() {
  const supabase = await createClient();
  const refDate = new Date().toISOString().slice(0, 10);

  const [{ data: pollData }, { data: respData }, { data: memberData }, { data: sectionData }] =
    await Promise.all([
      supabase
        .from("timeslot_polls")
        .select("id, title, section, tz, current_start, duration_min, shift_min, step_min, is_open, response_due")
        .order("section", { ascending: true }),
      supabase
        .from("timeslot_responses")
        .select("poll_id, member_id, current_ok, avail_start, avail_end, avail_tz, comment"),
      supabase.from("members").select("id, name, email").is("archived_at", null),
      supabase.from("member_sections").select("member_id, section"),
    ]);

  const polls = (pollData ?? []) as TimeslotPollRow[];
  const responses = (respData ?? []) as (Pick<
    TimeslotResponseRow,
    "poll_id" | "member_id" | "current_ok" | "avail_start" | "avail_end" | "avail_tz" | "comment"
  >)[];
  const members = (memberData ?? []) as Person[];
  const membersById = new Map(members.map((m) => [m.id, m]));

  // Who is in each section (a member counts for a section if any subject puts them there).
  const sectionMembers = new Map<Section, Set<string>>([["F1", new Set()], ["F2", new Set()]]);
  for (const r of (sectionData ?? []) as { member_id: string; section: Section }[]) {
    sectionMembers.get(r.section)?.add(r.member_id);
  }

  return (
    <CollapsibleSection title="Class time polls" id="class-time">
      <p className="mb-3 text-xs text-[#9AA2A6]">
        Cohort preference on the live-class time. Members only see this once the{" "}
        <strong>/class-time</strong> page is switched on in &ldquo;Pages &amp; visibility&rdquo;.
      </p>

      <div className="flex flex-col gap-5">
        {polls.map((poll) => {
          const config = toConfig(poll);
          const pollResponses = responses.filter((r) => r.poll_id === poll.id);
          const summary = aggregate(
            config,
            pollResponses.map<PollResponse>((r) => ({
              currentOk: r.current_ok,
              availStart: r.avail_start,
              availEnd: r.avail_end,
              availTz: r.avail_tz,
            })),
            refDate,
          );
          const max = Math.max(1, ...summary.candidates.map((c) => c.accepts));

          // Expected respondents = members in this poll's section (all if no section).
          const expectedIds = poll.section
            ? [...(sectionMembers.get(poll.section) ?? [])].filter((id) => membersById.has(id))
            : members.map((m) => m.id);
          const respondedIds = new Set(pollResponses.map((r) => r.member_id));
          const respondedCount = expectedIds.filter((id) => respondedIds.has(id)).length;
          const nonResponders = expectedIds
            .filter((id) => !respondedIds.has(id))
            .map((id) => membersById.get(id)!)
            .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));

          const comments = pollResponses
            .filter((r) => r.comment && r.comment.trim())
            .map((r) => {
              const m = membersById.get(r.member_id);
              return { who: m?.name?.trim() || m?.email || "—", comment: r.comment as string };
            });

          return (
            <div key={poll.id} className="rounded-xl border border-[#EEF1F2] p-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-semibold text-[#0E151B]">
                  {poll.title}
                  {!poll.is_open ? <span className="ml-2 text-xs text-[#9AA2A6]">(closed)</span> : null}
                </h3>
                <div className="flex items-center gap-2">
                  <CopyPollSummary text={summaryText(poll, summary)} />
                  <form action={setPollOpen}>
                    <input type="hidden" name="id" value={poll.id} />
                    <input type="hidden" name="open" value={poll.is_open ? "false" : "true"} />
                    <button className={smallBtn}>{poll.is_open ? "Close" : "Reopen"}</button>
                  </form>
                  {summary.total > 0 ? (
                    <form action={clearPollResponses}>
                      <input type="hidden" name="id" value={poll.id} />
                      <button className="rounded-md border border-[#E9C9C4] px-2 py-1 text-xs font-semibold text-[#C0392B] hover:bg-[#FBEEEC]">
                        Clear responses
                      </button>
                    </form>
                  ) : null}
                </div>
              </div>

              {/* Response progress + due date */}
              <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-[#5A656B]">
                <span>
                  <strong>{respondedCount}</strong> of <strong>{expectedIds.length}</strong> responded
                  {nonResponders.length ? (
                    <span className="text-[#9AA2A6]"> · {nonResponders.length} outstanding</span>
                  ) : null}
                </span>
                <form action={setPollDue} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={poll.id} />
                  <label className="text-xs text-[#9AA2A6]">
                    Respond by
                    <input type="date" name="response_due" defaultValue={poll.response_due ?? ""} className={`ml-1 ${inputCls}`} />
                  </label>
                  <button className={smallBtn}>Save</button>
                </form>
              </div>

              {summary.recommended ? (
                <p className="mb-3 text-sm text-[#5A656B]">
                  Recommended:{" "}
                  <strong className="text-[#023069]">{summary.recommended.label} {poll.tz}</strong>{" "}
                  ({summary.recommended.accepts}/{summary.total}) · {summary.currentOkCount} fine with current
                </p>
              ) : null}

              {/* Acceptance per candidate window (chronological). */}
              <ul className="flex flex-col gap-1">
                {summary.candidates.map((c) => {
                  const isRec = summary.recommended?.startMin === c.startMin;
                  return (
                    <li key={c.startMin} className="flex items-center gap-2 text-xs">
                      <span className={`w-28 shrink-0 tabular-nums ${c.isCurrent ? "font-semibold text-[#0E151B]" : "text-[#5A656B]"}`}>
                        {c.label}
                        {c.isCurrent ? " •" : ""}
                      </span>
                      <span className="flex h-4 flex-1 items-center overflow-hidden rounded bg-[#F1F3F4]">
                        <span
                          className={`h-full rounded ${isRec ? "bg-[#023069]" : "bg-[#9CB3C6]"}`}
                          style={{ width: `${Math.round((c.accepts / max) * 100)}%` }}
                        />
                      </span>
                      <span className="w-10 shrink-0 text-right tabular-nums text-[#5A656B]">{c.accepts}</span>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-2 text-[11px] text-[#9AA2A6]">
                Windows in {poll.tz.replace(/_/g, " ")}. • = current time. Bar = how many can attend.
              </p>

              {/* Chase non-responders (Outlook recipient list) */}
              {nonResponders.length ? (
                <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F4F6F7] pt-3">
                  <span className="text-xs text-[#5A656B]">{nonResponders.length} haven&apos;t responded:</span>
                  <CopyPollSummary text={outlookList(nonResponders)} label="Copy emails (Outlook)" />
                </div>
              ) : null}

              {/* Free-text comments */}
              {comments.length ? (
                <div className="mt-3 border-t border-[#F4F6F7] pt-3">
                  <p className="mb-1 text-xs font-medium text-[#5A656B]">Comments ({comments.length})</p>
                  <ul className="flex flex-col gap-1.5">
                    {comments.map((c, i) => (
                      <li key={i} className="text-xs text-[#3A4147]">
                        <span className="font-medium text-[#1E262C]">{c.who}:</span> {c.comment}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          );
        })}
        {polls.length === 0 ? <p className="text-sm text-[#9AA2A6]">No polls yet.</p> : null}
      </div>
    </CollapsibleSection>
  );
}
