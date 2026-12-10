import { createClient } from "@/lib/db/server";
import { displayName } from "@/lib/display";
import type { Section, SubjectRow } from "@/lib/db/types";
import { CollapsibleSection } from "./CollapsibleSection";
import { setMemberSection } from "./switch-actions";

const selectCls =
  "rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-xs text-[#0E151B]";
const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";

/**
 * Admin editor for each member's F1/F2 section, per switch-enabled subject.
 * Sections are normally seeded in bulk; this is for fixing individuals, adding
 * the not-yet-joined people once they sign in, and future modules.
 */
export async function MemberSectionsAdmin() {
  const supabase = await createClient();

  const [{ data: subjectsData }, { data: membersData }, { data: sectionsData }] =
    await Promise.all([
      supabase
        .from("subjects")
        .select("id, name")
        .eq("switch_enabled", true)
        .order("name", { ascending: true }),
      supabase
        .from("members")
        .select("id, name, email")
        .is("archived_at", null),
      supabase.from("member_sections").select("member_id, subject_id, section"),
    ]);

  const subjects = (subjectsData ?? []) as Pick<SubjectRow, "id" | "name">[];
  const members = ((membersData ?? []) as { id: string; name: string | null; email: string }[])
    .slice()
    .sort((a, b) => displayName(a).localeCompare(displayName(b)));
  // (subjectId → memberId → section)
  const bySubject = new Map<string, Map<string, Section>>();
  for (const r of (sectionsData ?? []) as { member_id: string; subject_id: string; section: Section }[]) {
    if (!bySubject.has(r.subject_id)) bySubject.set(r.subject_id, new Map());
    bySubject.get(r.subject_id)!.set(r.member_id, r.section);
  }

  return (
    <CollapsibleSection title="Member sections (F1/F2)" id="member-sections">
      <p className="mb-3 text-xs text-[#9AA2A6]">
        Each member&apos;s timeslot per switch-enabled subject. Usually seeded in
        bulk; edit here to fix individuals or set sections for a new module.
      </p>
      {subjects.length === 0 ? (
        <p className="text-sm text-[#9AA2A6]">No switch-enabled subjects yet.</p>
      ) : null}
      <div className="flex flex-col gap-3">
        {subjects.map((s) => {
          const sectionByMember = bySubject.get(s.id) ?? new Map<string, Section>();
          const assignedCount = members.filter((m) => sectionByMember.has(m.id)).length;
          return (
            <details key={s.id} className="group/sec rounded-xl border border-[#EEF1F2]">
              <summary className="flex cursor-pointer select-none items-center justify-between gap-2 p-4 [&::-webkit-details-marker]:hidden">
                <span className="font-semibold text-[#0E151B]">
                  {s.name}
                  <span className="ml-2 text-xs font-normal text-[#9AA2A6]">
                    {assignedCount}/{members.length} assigned
                  </span>
                </span>
                <span className="text-xs text-[#9AA2A6] transition-transform group-open/sec:rotate-90">▸</span>
              </summary>
              <ul className="divide-y divide-[#F4F6F7] border-t border-[#EEF1F2] p-4">
                {members.map((m) => {
                  const current = sectionByMember.get(m.id) ?? "";
                  return (
                    <li key={m.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
                      <span className="truncate text-[#1E262C]">
                        {displayName(m)} <span className="text-xs text-[#9AA2A6]">· {m.email}</span>
                      </span>
                      <form action={setMemberSection} className="flex items-center gap-2">
                        <input type="hidden" name="member_id" value={m.id} />
                        <input type="hidden" name="subject_id" value={s.id} />
                        <select
                          name="section"
                          defaultValue={current}
                          aria-label={`Section for ${displayName(m)} in ${s.name}`}
                          className={selectCls}
                        >
                          <option value="">—</option>
                          <option value="F1">F1</option>
                          <option value="F2">F2</option>
                        </select>
                        <button type="submit" className={smallBtn}>Save</button>
                      </form>
                    </li>
                  );
                })}
                {members.length === 0 ? (
                  <li className="py-1.5 text-[#9AA2A6]">No members yet.</li>
                ) : null}
              </ul>
            </details>
          );
        })}
      </div>
    </CollapsibleSection>
  );
}
