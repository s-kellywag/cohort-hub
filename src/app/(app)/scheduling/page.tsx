import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import type {
  CohortMemberProfileRow,
  GroupMemberRow,
  GroupRow,
  GroupSubjectRow,
  SubjectRow,
} from "@/lib/db/types";
import { TimezoneGrid, type Teammate } from "./TimezoneGrid";
import { MeetingComposer } from "./MeetingComposer";
import { WhatsappLinkForm } from "./WhatsappLinkForm";
import { DismissibleHint } from "../DismissibleHint";

export const metadata = { title: "Meeting scheduling" };

function unique<T>(xs: T[]): T[] {
  return Array.from(new Set(xs));
}

export default async function SchedulingPage() {
  const me = await requirePageEnabled("/scheduling");
  const supabase = await createClient();

  const { data: myMemberships } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("member_id", me.id);
  const myGroupIds = unique((myMemberships ?? []).map((r) => r.group_id as string));

  // Fetch everything for my groups in parallel (empty-safe).
  const [groupsRes, gmRes, gsRes] = await Promise.all([
    myGroupIds.length
      ? supabase.from("groups").select("id, name, whatsapp_url, created_at").in("id", myGroupIds)
      : Promise.resolve({ data: [] as GroupRow[] }),
    myGroupIds.length
      ? supabase.from("group_members").select("group_id, member_id, created_at").in("group_id", myGroupIds)
      : Promise.resolve({ data: [] as GroupMemberRow[] }),
    myGroupIds.length
      ? supabase.from("group_subjects").select("group_id, subject_id, created_at").in("group_id", myGroupIds)
      : Promise.resolve({ data: [] as GroupSubjectRow[] }),
  ]);

  const groups = (groupsRes.data ?? []) as GroupRow[];
  const groupMembers = (gmRes.data ?? []) as GroupMemberRow[];
  const groupSubjects = (gsRes.data ?? []) as GroupSubjectRow[];

  const subjectIds = unique(groupSubjects.map((g) => g.subject_id));
  const memberIds = unique(groupMembers.map((g) => g.member_id));

  const [subjectsRes, profilesRes] = await Promise.all([
    subjectIds.length
      ? supabase.from("subjects").select("id, name, code, created_at").in("id", subjectIds)
      : Promise.resolve({ data: [] as SubjectRow[] }),
    memberIds.length
      ? supabase
          .from("cohort_member_profiles")
          .select("id, name, timezone, home_city, work_start, work_end")
          .in("id", memberIds)
      : Promise.resolve({ data: [] as CohortMemberProfileRow[] }),
  ]);

  const subjectsById = new Map(((subjectsRes.data ?? []) as SubjectRow[]).map((s) => [s.id, s]));
  const profilesById = new Map(
    ((profilesRes.data ?? []) as CohortMemberProfileRow[]).map((p) => [p.id, p]),
  );

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          Meeting scheduling
        </h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Find times that work across your working groups&apos; timezones. Groups are
          set by the program office.
        </p>
      </div>

      {!me.timezone ? (
        <DismissibleHint
          storageKey="scheduling-set-timezone"
          className="rounded-2xl border border-[#F0E3C4] bg-[#FFF9EC] p-4 text-sm text-[#7A5B12]"
        >
          Set your timezone on your{" "}
          <Link href="/profile" className="font-semibold underline">
            profile
          </Link>{" "}
          so teammates can see your local time (and the grid below anchors to your day).
        </DismissibleHint>
      ) : null}

      {groups.length === 0 ? (
        <div className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#5A656B]">
          You&apos;re not in any working groups yet. Once academic administration
          assigns them, an admin adds them here and they&apos;ll show up
          automatically.
        </div>
      ) : null}

      {groups.map((g) => {
        const subjects = groupSubjects
          .filter((gs) => gs.group_id === g.id)
          .map((gs) => subjectsById.get(gs.subject_id))
          .filter((s): s is SubjectRow => Boolean(s));
        const teammates: Teammate[] = groupMembers
          .filter((gm) => gm.group_id === g.id)
          .map((gm) => profilesById.get(gm.member_id))
          .filter((p): p is CohortMemberProfileRow => Boolean(p))
          .map((p) => ({
            id: p.id,
            name: p.name?.trim() || "Unnamed member",
            timezone: p.timezone,
            homeCity: p.home_city,
            workStart: p.work_start,
            workEnd: p.work_end,
          }));

        return (
          <section key={g.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display font-semibold text-[#0E151B]">
                👥 {g.name}
                <span className="ml-2 text-xs font-normal text-[#9AA2A6]">
                  {teammates.length} member{teammates.length === 1 ? "" : "s"}
                </span>
              </h2>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <span
                    key={s.id}
                    className="rounded-full bg-[#E7EDF1] px-2 py-1 text-xs text-[#023069]"
                  >
                    {s.name}
                  </span>
                ))}
              </div>
            </div>

            <div className="mb-4">
              <p className="mb-1 text-xs font-medium text-[#5A656B]">WhatsApp group</p>
              {g.whatsapp_url ? (
                <a
                  href={g.whatsapp_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mb-2 inline-block text-sm font-semibold text-[#023069] underline"
                >
                  Open WhatsApp group ↗
                </a>
              ) : null}
              <WhatsappLinkForm groupId={g.id} current={g.whatsapp_url} />
            </div>

            <p className="mb-2 text-xs font-medium text-[#5A656B]">Timezone overlap</p>
            <TimezoneGrid viewerTz={me.timezone ?? ""} teammates={teammates} />

            <div className="mt-4 border-t border-[#EEF1F2] pt-4">
              <MeetingComposer
                groupId={g.id}
                groupName={g.name}
                whatsappUrl={g.whatsapp_url}
              />
            </div>
          </section>
        );
      })}
    </div>
  );
}
