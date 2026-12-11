import Link from "next/link";
import { SITE } from "@/config/site";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { getSwitchAnchor } from "@/lib/config";
import type {
  ClassDayMemberRow,
  Section,
  SubjectRow,
  SwitchRequestRow,
} from "@/lib/db/types";
import {
  canRequestSwitch,
  oppositeSection,
  switchDeadlineMs,
} from "./policy";
import { SwitchRequestForm } from "./SwitchRequestForm";
import { cancelSwitchRequest } from "./actions";

export const metadata = { title: "Class switches" };

const ACTIVE: SwitchRequestRow["status"][] = ["pending", "approved"];

/** The member-facing label for a timeslot (src/config/site.ts). */
function slotLabel(section: Section): string {
  return SITE.sections[section];
}

export default async function SwitchesPage() {
  const member = await requirePageEnabled("/switches");
  const supabase = await createClient();
  const admin = createAdminClient();
  const anchor = await getSwitchAnchor();
  const todayYmd = new Date().toISOString().slice(0, 10);

  // Switch-enabled subjects + my section in each.
  const [{ data: subjectsData }, { data: sectionsData }] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, switch_enabled, switches_per_student")
      .eq("switch_enabled", true)
      .order("name", { ascending: true }),
    supabase.from("member_sections").select("subject_id, section").eq("member_id", member.id),
  ]);

  const sectionBySubject = new Map<string, Section>(
    (sectionsData ?? []).map((r) => [r.subject_id as string, r.section as Section]),
  );
  const subjects = ((subjectsData ?? []) as Pick<
    SubjectRow,
    "id" | "name" | "switch_enabled" | "switches_per_student"
  >[]).filter((s) => sectionBySubject.has(s.id));

  const subjectIds = subjects.map((s) => s.id);

  // Upcoming class days (zoom-free member view) + my requests.
  const [{ data: daysData }, { data: myReqData }] = await Promise.all([
    subjectIds.length
      ? supabase
          .from("class_days_member")
          .select("id, subject_id, date, earlier_cap, later_cap")
          .in("subject_id", subjectIds)
          .gte("date", todayYmd)
          .order("date", { ascending: true })
      : Promise.resolve({ data: [] as ClassDayMemberRow[] }),
    supabase
      .from("switch_requests")
      .select("id, class_day_id, from_section, to_section, status, created_at")
      .eq("member_id", member.id),
  ]);

  const classDays = (daysData ?? []) as ClassDayMemberRow[];
  const myRequests = (myReqData ?? []) as SwitchRequestRow[];
  const classDayIds = classDays.map((d) => d.id);

  // My active request per class day (at most one, by the partial unique index).
  const myActiveByDay = new Map<string, SwitchRequestRow>();
  for (const r of myRequests) {
    if (ACTIVE.includes(r.status)) myActiveByDay.set(r.class_day_id, r);
  }

  // Active requests INTO each slot, per class day (counts only — service role).
  const { data: activeReqs } = classDayIds.length
    ? await admin
        .from("switch_requests")
        .select("class_day_id, to_section")
        .in("class_day_id", classDayIds)
        .in("status", ACTIVE)
    : { data: [] as { class_day_id: string; to_section: Section }[] };
  const intoCount = new Map<string, number>(); // key `${dayId}:${section}`
  for (const r of activeReqs ?? []) {
    const k = `${r.class_day_id}:${r.to_section}`;
    intoCount.set(k, (intoCount.get(k) ?? 0) + 1);
  }

  // Zoom links for my approved requests (service role; only this member sees them).
  const approvedDayIds = myRequests
    .filter((r) => r.status === "approved")
    .map((r) => r.class_day_id);
  const { data: zoomRows } = approvedDayIds.length
    ? await admin
        .from("class_days")
        .select("id, earlier_zoom_url, later_zoom_url")
        .in("id", approvedDayIds)
    : { data: [] as { id: string; earlier_zoom_url: string | null; later_zoom_url: string | null }[] };
  const zoomByDay = new Map(
    (zoomRows ?? []).map((z) => [z.id as string, z]),
  );

  // Allowance used per subject (my active requests, by the day's subject).
  const subjectByDay = new Map(classDays.map((d) => [d.id, d.subject_id]));
  const usedBySubject = new Map<string, number>();
  for (const r of myActiveByDay.values()) {
    const sid = subjectByDay.get(r.class_day_id);
    if (sid) usedBySubject.set(sid, (usedBySubject.get(sid) ?? 0) + 1);
  }

  const nowMs = new Date().getTime();

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          Class switches
        </h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Request to attend the other timeslot (F1 ⇄ F2) for a class. Requests must
          be in 24h before the earlier session and are approved by admins.
        </p>
      </div>

      {subjects.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#5A656B]">
          No switchable subjects right now. When switching opens for a subject
          you&apos;re enrolled in, it&apos;ll appear here.
        </div>
      ) : null}

      {subjects.map((subject) => {
        const section = sectionBySubject.get(subject.id) as Section;
        const target = oppositeSection(section);
        const used = usedBySubject.get(subject.id) ?? 0;
        const allowanceLeft = subject.switches_per_student - used;
        const days = classDays.filter((d) => d.subject_id === subject.id);

        return (
          <section key={subject.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="font-display font-semibold text-[#0E151B]">{subject.name}</h2>
              <span className="text-xs text-[#5A656B]">
                Your section: <strong>{section}</strong> ·{" "}
                <strong>{Math.max(0, allowanceLeft)}</strong> of {subject.switches_per_student} switches left
              </span>
            </div>

            <ul className="divide-y divide-[#EEF1F2]">
              {days.map((day) => {
                const mine = myActiveByDay.get(day.id);
                const cap = target === "F1" ? day.earlier_cap : day.later_cap;
                const used = intoCount.get(`${day.id}:${target}`) ?? 0;
                const capacityLeft = cap - used;
                const deadlineMs = switchDeadlineMs(day.date, anchor.time, anchor.tz);
                const verdict = canRequestSwitch({
                  switchEnabled: subject.switch_enabled,
                  nowMs,
                  deadlineMs,
                  allowanceLeft,
                  capacityLeft,
                });
                const zoom = mine?.status === "approved" ? zoomByDay.get(day.id) : undefined;
                const zoomUrl = zoom
                  ? target === "F1"
                    ? zoom.earlier_zoom_url
                    : zoom.later_zoom_url
                  : null;

                return (
                  <li key={day.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                    <div className="text-[#1E262C]">
                      <span className="font-medium">{day.date}</span>
                      <span className="text-[#9AA2A6]">
                        {" "}· you&apos;re in {slotLabel(section)} → switch to {slotLabel(target)}
                      </span>
                    </div>

                    {mine?.status === "approved" ? (
                      <div className="text-right">
                        <span className="text-xs font-semibold text-[#023069]">✅ Approved</span>
                        {zoomUrl ? (
                          <a
                            href={zoomUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-xs font-semibold text-[#023069] underline"
                          >
                            Join link ↗
                          </a>
                        ) : (
                          <span className="ml-2 text-[11px] text-[#9AA2A6]">link to follow</span>
                        )}
                      </div>
                    ) : mine?.status === "pending" ? (
                      <form action={cancelSwitchRequest} className="flex items-center gap-2">
                        <span className="text-xs text-[#B0792E]">⏳ Pending</span>
                        <input type="hidden" name="id" value={mine.id} />
                        <button type="submit" className="text-xs text-[#C0392B] hover:text-[#a32f22]">
                          Cancel
                        </button>
                      </form>
                    ) : verdict.ok ? (
                      <SwitchRequestForm classDayId={day.id} />
                    ) : (
                      <span className="text-right text-[11px] text-[#9AA2A6]">{verdict.reason}</span>
                    )}
                  </li>
                );
              })}
              {days.length === 0 ? (
                <li className="py-3 text-[#9AA2A6]">No upcoming class days yet.</li>
              ) : null}
            </ul>
          </section>
        );
      })}

      <p className="text-xs text-[#9AA2A6]">
        Set your timezone and details on your{" "}
        <Link href="/profile" className="underline">profile</Link>.
      </p>
    </div>
  );
}
