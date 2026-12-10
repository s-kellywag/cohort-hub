import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import type { Section, TimeslotPollRow, TimeslotResponseRow } from "@/lib/db/types";
import { parseHHMM, windowLabelInTz } from "./aggregate";
import { PollResponseForm } from "./PollResponseForm";

export const metadata = { title: "Class time" };

export default async function ClassTimePage() {
  const member = await requirePageEnabled("/class-time");
  const supabase = await createClient();
  const refDate = new Date().toISOString().slice(0, 10);

  // The member's section(s), to show only the relevant poll(s).
  const { data: sectionRows } = await supabase
    .from("member_sections")
    .select("section")
    .eq("member_id", member.id);
  const mySections = new Set((sectionRows ?? []).map((r) => r.section as Section));

  const { data: pollData } = await supabase
    .from("timeslot_polls")
    .select("id, title, section, tz, current_start, duration_min, shift_min, step_min, is_open, response_due")
    .eq("is_open", true)
    .order("section", { ascending: true });
  const allPolls = (pollData ?? []) as TimeslotPollRow[];
  // Show polls for the member's section(s); if they have none, show all (with a nudge).
  const polls =
    mySections.size > 0
      ? allPolls.filter((p) => !p.section || mySections.has(p.section))
      : allPolls;

  const { data: respData } = await supabase
    .from("timeslot_responses")
    .select("poll_id, current_ok, avail_start, avail_end, comment")
    .eq("member_id", member.id);
  const myResponse = new Map(
    ((respData ?? []) as Pick<TimeslotResponseRow, "poll_id" | "current_ok" | "avail_start" | "avail_end" | "comment">[]).map(
      (r) => [r.poll_id, r],
    ),
  );

  const localTz = member.timezone ?? null;

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          Class time check
        </h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Help us pick the best time for the live class. The chosen time applies to
          <strong> both the Wednesday and Friday</strong> classes. If a change happens it&apos;ll be
          small (within 3 hours) and the class stays 2 hours.
        </p>
      </div>

      {!localTz ? (
        <div className="rounded-2xl border border-[#F0E3C4] bg-[#FFF9EC] p-4 text-sm text-[#7A5B12]">
          Set your timezone on your{" "}
          <Link href="/profile" className="font-semibold underline">profile</Link>{" "}
          so we can show class times in your local time and place your availability correctly.
        </div>
      ) : null}

      {polls.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          No open class-time checks right now.
        </p>
      ) : (
        polls.map((p) => {
          const currentCet = windowLabelInTz(p.tz, parseHHMM(p.current_start), p.duration_min, p.tz, refDate);
          const currentLocal = localTz
            ? windowLabelInTz(p.tz, parseHHMM(p.current_start), p.duration_min, localTz, refDate)
            : null;
          const mine = myResponse.get(p.id);
          return (
            <section key={p.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
              <h2 className="font-display font-semibold text-[#0E151B]">{p.title}</h2>
              <p className="mt-1 text-sm text-[#5A656B]">
                Current time: <strong>{currentCet} {p.tz.replace(/_/g, " ")}</strong>
                {currentLocal ? (
                  <span className="text-[#9AA2A6]"> · {currentLocal} your time</span>
                ) : null}
              </p>
              {p.response_due ? (
                <p className="mt-1 text-xs font-semibold text-[#B0792E]">
                  Please respond by {p.response_due}.
                </p>
              ) : null}
              {mine ? (
                <p className="mt-2 text-xs text-[#023069]">
                  ✓ You responded: {mine.current_ok ? "current time is fine" : `available ${mine.avail_start}–${mine.avail_end} (your time)`}. You can update it below.
                </p>
              ) : null}
              <PollResponseForm
                pollId={p.id}
                hasTimezone={Boolean(localTz)}
                existing={
                  mine
                    ? { currentOk: mine.current_ok, availStart: mine.avail_start, availEnd: mine.avail_end, comment: mine.comment }
                    : null
                }
              />
            </section>
          );
        })
      )}
    </div>
  );
}
