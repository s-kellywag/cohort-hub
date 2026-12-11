import { displayName } from "@/lib/display";
import type { GroupMemberRow, GroupRow, GroupSubjectRow, SubjectRow } from "@/lib/db/types";
import { CollapsibleSection } from "./CollapsibleSection";
import {
  addGroup,
  addGroupMember,
  addSubject,
  deleteGroup,
  deleteSubject,
  linkGroupSubject,
  removeGroupMember,
  updateGroup,
  unlinkGroupSubject,
} from "./scheduling-actions";

type AssignableMember = { id: string; name: string | null; email: string };

const inputCls =
  "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";
const primaryBtn =
  "self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]";
const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";
const deleteBtn = "text-xs text-[#C0392B] hover:text-[#a32f22]";

export function GroupManager({
  subjects,
  groups,
  members,
  groupMembers,
  groupSubjects,
}: {
  subjects: SubjectRow[];
  groups: GroupRow[];
  members: AssignableMember[];
  groupMembers: GroupMemberRow[];
  groupSubjects: GroupSubjectRow[];
}) {
  const subjectsById = new Map(subjects.map((s) => [s.id, s]));
  const membersById = new Map(members.map((m) => [m.id, m]));
  const memberLabel = (m: AssignableMember) => `${displayName(m)} · ${m.email}`;
  // Which group(s) each member is already in, so a reshuffle for a new module
  // can be done from one screen.
  const groupNamesByMember = new Map<string, string[]>();
  for (const gm of groupMembers) {
    const g = groups.find((x) => x.id === gm.group_id);
    if (!g) continue;
    groupNamesByMember.set(gm.member_id, [...(groupNamesByMember.get(gm.member_id) ?? []), g.name]);
  }
  const ungrouped = members.filter((m) => !groupNamesByMember.has(m.id));

  return (
    <>
      {/* Subjects */}
      <CollapsibleSection title="Subjects" count={subjects.length} id="subjects">
        <form action={addSubject} className="mb-4 grid gap-3 sm:grid-cols-3">
          <input name="name" required placeholder="Subject name (e.g. Financial Markets)" className={inputCls} />
          <input name="code" placeholder="Code (optional)" className={inputCls} />
          <button type="submit" className={primaryBtn}>Add subject</button>
        </form>
        <ul className="divide-y divide-[#EEF1F2]">
          {subjects.map((s) => (
            <li key={s.id} className="flex items-center justify-between py-2 text-sm">
              <span className="text-[#1E262C]">
                📘 {s.name}
                {s.code ? <span className="text-[#9AA2A6]"> · {s.code}</span> : null}
              </span>
              <form action={deleteSubject}>
                <input type="hidden" name="id" value={s.id} />
                <button type="submit" className={deleteBtn}>Delete</button>
              </form>
            </li>
          ))}
          {subjects.length === 0 ? (
            <li className="py-2 text-[#9AA2A6]">No subjects yet.</li>
          ) : null}
        </ul>
      </CollapsibleSection>

      {/* Working groups */}
      <CollapsibleSection title="Working groups" count={groups.length} id="groups">
        <p className="mb-3 text-xs text-[#9AA2A6]">
          Assign members to a group and link the subjects it covers. Members must
          have signed in at least once before they can be added. Open a group to
          rename it, set its WhatsApp link, or add several members at once (hold
          Ctrl or ⌘ to pick more than one).
        </p>
        {ungrouped.length > 0 ? (
          <details className="mb-3 rounded-lg bg-[#FBF6EE] px-3 py-2 text-xs text-[#8A6A3A]">
            <summary className="cursor-pointer font-semibold">
              {ungrouped.length} member{ungrouped.length === 1 ? "" : "s"} not in any group
            </summary>
            <p className="mt-1">{ungrouped.map((m) => displayName(m)).join(", ")}</p>
          </details>
        ) : null}
        <form action={addGroup} className="mb-4 flex flex-wrap gap-3">
          <input name="name" required placeholder="Group name (e.g. Group A)" className={`${inputCls} flex-1`} />
          <button type="submit" className={primaryBtn}>Add group</button>
        </form>

        <div className="flex flex-col gap-4">
          {groups.map((g) => {
            const memberIds = groupMembers.filter((gm) => gm.group_id === g.id).map((gm) => gm.member_id);
            const subjectIds = groupSubjects.filter((gs) => gs.group_id === g.id).map((gs) => gs.subject_id);
            const availableMembers = members.filter((m) => !memberIds.includes(m.id));
            const availableSubjects = subjects.filter((s) => !subjectIds.includes(s.id));

            return (
              <details key={g.id} className="group/grp rounded-xl border border-[#EEF1F2]">
                <summary className="flex cursor-pointer select-none items-center justify-between gap-2 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="font-semibold text-[#0E151B]">
                    👥 {g.name}
                    <span className="ml-2 text-xs font-normal text-[#9AA2A6]">
                      {memberIds.length} member{memberIds.length === 1 ? "" : "s"}
                    </span>
                  </span>
                  <span className="text-xs text-[#9AA2A6] transition-transform group-open/grp:rotate-90">▸</span>
                </summary>
                <div className="border-t border-[#EEF1F2] p-4">
                  <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
                    <form action={updateGroup} className="flex flex-1 flex-wrap items-end gap-2">
                      <input type="hidden" name="id" value={g.id} />
                      <label className="text-xs text-[#5A656B]">
                        Name
                        <input name="name" required defaultValue={g.name} className={`mt-1 block ${inputCls}`} />
                      </label>
                      <label className="min-w-[14rem] flex-1 text-xs text-[#5A656B]">
                        WhatsApp link
                        <input
                          name="whatsapp_url"
                          type="url"
                          defaultValue={g.whatsapp_url ?? ""}
                          placeholder="https://chat.whatsapp.com/…"
                          className={`mt-1 block w-full ${inputCls}`}
                        />
                      </label>
                      <button type="submit" className={smallBtn}>Save</button>
                    </form>
                    <form action={deleteGroup}>
                      <input type="hidden" name="id" value={g.id} />
                      <button type="submit" className={deleteBtn}>Delete group</button>
                    </form>
                  </div>

                {/* Subjects this group covers */}
                <div className="mb-3">
                  <p className="mb-1 text-xs font-medium text-[#5A656B]">Subjects</p>
                  <div className="mb-2 flex flex-wrap gap-2">
                    {subjectIds.map((sid) => {
                      const s = subjectsById.get(sid);
                      if (!s) return null;
                      return (
                        <span key={sid} className="inline-flex items-center gap-1 rounded-full bg-[#E7EDF1] px-2 py-1 text-xs text-[#023069]">
                          {s.name}
                          <form action={unlinkGroupSubject} className="inline">
                            <input type="hidden" name="group_id" value={g.id} />
                            <input type="hidden" name="subject_id" value={sid} />
                            <button type="submit" aria-label={`Unlink ${s.name}`} className="text-[#023069] hover:text-[#02214A]">×</button>
                          </form>
                        </span>
                      );
                    })}
                    {subjectIds.length === 0 ? <span className="text-xs text-[#9AA2A6]">None linked.</span> : null}
                  </div>
                  {availableSubjects.length > 0 ? (
                    <form action={linkGroupSubject} className="flex gap-2">
                      <input type="hidden" name="group_id" value={g.id} />
                      <select name="subject_id" required aria-label={`Link a subject to ${g.name}`} className={`${inputCls} text-xs`}>
                        <option value="">Link a subject…</option>
                        {availableSubjects.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                      <button type="submit" className={smallBtn}>Link</button>
                    </form>
                  ) : null}
                </div>

                {/* Members */}
                <div>
                  <p className="mb-1 text-xs font-medium text-[#5A656B]">Members</p>
                  <ul className="mb-2 divide-y divide-[#F4F6F7]">
                    {memberIds.map((mid) => {
                      const m = membersById.get(mid);
                      return (
                        <li key={mid} className="flex items-center justify-between py-1.5 text-sm">
                          <span className="text-[#1E262C]">{m ? memberLabel(m) : mid}</span>
                          <form action={removeGroupMember}>
                            <input type="hidden" name="group_id" value={g.id} />
                            <input type="hidden" name="member_id" value={mid} />
                            <button type="submit" aria-label={`Remove ${m ? displayName(m) : mid} from ${g.name}`} className={deleteBtn}>Remove</button>
                          </form>
                        </li>
                      );
                    })}
                    {memberIds.length === 0 ? <li className="py-1.5 text-[#9AA2A6]">No members yet.</li> : null}
                  </ul>
                  {availableMembers.length > 0 ? (
                    <form action={addGroupMember} className="flex gap-2">
                      <input type="hidden" name="group_id" value={g.id} />
                      <select
                        name="member_id"
                        multiple
                        required
                        size={Math.min(6, availableMembers.length)}
                        aria-label={`Add members to ${g.name}`}
                        className={`${inputCls} flex-1 text-xs`}
                      >
                        {availableMembers.map((m) => {
                          const other = groupNamesByMember.get(m.id);
                          return (
                            <option key={m.id} value={m.id}>
                              {memberLabel(m)}
                              {other ? ` (in ${other.join(", ")})` : ""}
                            </option>
                          );
                        })}
                      </select>
                      <button type="submit" className={`${smallBtn} self-start`}>Add selected</button>
                    </form>
                  ) : null}
                </div>
                </div>
              </details>
            );
          })}
          {groups.length === 0 ? (
            <p className="text-sm text-[#9AA2A6]">No groups yet.</p>
          ) : null}
        </div>
      </CollapsibleSection>
    </>
  );
}
