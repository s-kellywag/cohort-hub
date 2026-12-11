import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { getSwitchAnchor } from "@/lib/config";
import type { ClassDayRow, SubjectRow, SwitchRequestRow } from "@/lib/db/types";
import { CollapsibleSection } from "./CollapsibleSection";
import {
  addClassDay,
  approveSwitch,
  deleteClassDay,
  denySwitch,
  setClassDayZoom,
  setSubjectSwitchConfig,
  setSwitchAnchor,
} from "./switch-actions";

const inputCls =
  "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";
const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";
const deleteBtn = "text-xs text-[#C0392B] hover:text-[#a32f22]";

type ReqRow = Pick<
  SwitchRequestRow,
  "id" | "member_id" | "class_day_id" | "from_section" | "to_section" | "status" | "created_at"
>;

export async function SwitchAdmin() {
  const supabase = await createClient();
  const admin = createAdminClient();
  const anchor = await getSwitchAnchor();

  // Subjects come through the access rules (this admin's cohort only); the
  // service-key reads below are then limited to those subjects' class days.
  const { data: subjectsData } = await supabase
    .from("subjects")
    .select("id, name, switch_enabled, switches_per_student")
    .order("name", { ascending: true });
  const subjectIds = (subjectsData ?? []).map((s) => s.id as string);
  const { data: daysData } = subjectIds.length
    ? await admin.from("class_days").select("*").in("subject_id", subjectIds).order("date", { ascending: true })
    : { data: [] };
  const dayIds = (daysData ?? []).map((d) => d.id as string);
  const { data: reqData } = dayIds.length
    ? await admin
        .from("switch_requests")
        .select("id, member_id, class_day_id, from_section, to_section, status, created_at")
        .in("class_day_id", dayIds)
        .in("status", ["pending", "approved"])
    : { data: [] };

  const subjects = (subjectsData ?? []) as Pick<
    SubjectRow,
    "id" | "name" | "switch_enabled" | "switches_per_student"
  >[];
  const days = (daysData ?? []) as ClassDayRow[];
  const reqs = (reqData ?? []) as ReqRow[];

  // Resolve member names for the queue/summary.
  const memberIds = Array.from(new Set(reqs.map((r) => r.member_id)));
  const { data: people } = memberIds.length
    ? await admin.from("members").select("id, name, email").in("id", memberIds)
    : { data: [] as { id: string; name: string | null; email: string }[] };
  const nameById = new Map(
    (people ?? []).map((p) => [p.id as string, (p.name?.trim() || (p.email as string)) as string]),
  );

  const subjectById = new Map(subjects.map((s) => [s.id, s]));
  const dayById = new Map(days.map((d) => [d.id, d]));
  const dayLabel = (id: string) => {
    const d = dayById.get(id);
    if (!d) return id;
    return `${subjectById.get(d.subject_id)?.name ?? "?"} · ${d.date}`;
  };

  const pending = reqs.filter((r) => r.status === "pending");
  const approved = reqs.filter((r) => r.status === "approved");

  // Approved grouped by class day, for the pre-class summary.
  const approvedByDay = new Map<string, ReqRow[]>();
  for (const r of approved) {
    approvedByDay.set(r.class_day_id, [...(approvedByDay.get(r.class_day_id) ?? []), r]);
  }

  return (
    <CollapsibleSection title="Class switches" count={pending.length} id="switches">
      <p className="mb-4 text-xs text-[#9AA2A6]">
        Enable switching per subject, set class days + Zoom links, and approve requests.
        Members only see this feature once the <strong>/switches</strong> page is switched on
        in &ldquo;Pages &amp; visibility&rdquo; above.
      </p>

      {/* Deadline anchor */}
      <form action={setSwitchAnchor} className="mb-5 flex flex-wrap items-end gap-2">
        <label className="text-xs text-[#5A656B]">
          Earlier-session start (24h deadline is measured from this; {anchor.tz})
          <input name="time" type="time" defaultValue={anchor.time} className={`mt-1 block ${inputCls}`} />
        </label>
        <button type="submit" className={smallBtn}>Save deadline anchor</button>
      </form>

      {/* Per-subject config + class days */}
      <div className="flex flex-col gap-4">
        {subjects.map((s) => {
          const subjectDays = days.filter((d) => d.subject_id === s.id);
          return (
            <div key={s.id} className="rounded-xl border border-[#EEF1F2] p-4">
              <form action={setSubjectSwitchConfig} className="mb-3 flex flex-wrap items-center gap-3">
                <input type="hidden" name="subject_id" value={s.id} />
                <span className="font-semibold text-[#0E151B]">{s.name}</span>
                <label className="flex items-center gap-2 text-xs text-[#5A656B]">
                  <input type="checkbox" name="switch_enabled" defaultChecked={s.switch_enabled} />
                  switching enabled
                </label>
                <label className="text-xs text-[#5A656B]">
                  switches/student
                  <input
                    name="switches_per_student"
                    type="number"
                    min={0}
                    max={20}
                    defaultValue={s.switches_per_student}
                    className={`ml-1 w-16 ${inputCls}`}
                  />
                </label>
                <button type="submit" className={smallBtn}>Save</button>
              </form>

              {/* class days for this subject */}
              <ul className="mb-2 divide-y divide-[#F4F6F7]">
                {subjectDays.map((d) => (
                  <li key={d.id} className="py-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-[#1E262C]">
                        {d.date}
                        <span className="ml-2 text-xs text-[#9AA2A6]">
                          caps: F1 {d.earlier_cap} · F2 {d.later_cap}
                        </span>
                      </span>
                      <form action={deleteClassDay}>
                        <input type="hidden" name="id" value={d.id} />
                        <button type="submit" className={deleteBtn}>Delete</button>
                      </form>
                    </div>
                    <form action={setClassDayZoom} className="mt-1 flex flex-wrap items-center gap-2">
                      <input type="hidden" name="id" value={d.id} />
                      <input
                        name="earlier_zoom_url"
                        type="url"
                        defaultValue={d.earlier_zoom_url ?? ""}
                        placeholder="F1 (earlier) Zoom link"
                        className={`flex-1 ${inputCls} text-xs`}
                      />
                      <input
                        name="later_zoom_url"
                        type="url"
                        defaultValue={d.later_zoom_url ?? ""}
                        placeholder="F2 (later) Zoom link"
                        className={`flex-1 ${inputCls} text-xs`}
                      />
                      <button type="submit" className={smallBtn}>Save links</button>
                    </form>
                  </li>
                ))}
                {subjectDays.length === 0 ? (
                  <li className="py-2 text-xs text-[#9AA2A6]">No class days yet.</li>
                ) : null}
              </ul>

              <form action={addClassDay} className="flex flex-wrap items-end gap-2">
                <input type="hidden" name="subject_id" value={s.id} />
                <label className="text-xs text-[#5A656B]">
                  Add date
                  <input name="date" type="date" required className={`mt-1 block ${inputCls} text-xs`} />
                </label>
                <label className="text-xs text-[#5A656B]">
                  F1 cap
                  <input name="earlier_cap" type="number" min={0} defaultValue={2} className={`ml-1 w-14 ${inputCls} text-xs`} />
                </label>
                <label className="text-xs text-[#5A656B]">
                  F2 cap
                  <input name="later_cap" type="number" min={0} defaultValue={2} className={`ml-1 w-14 ${inputCls} text-xs`} />
                </label>
                <button type="submit" className={smallBtn}>Add class day</button>
              </form>
            </div>
          );
        })}
        {subjects.length === 0 ? (
          <p className="text-sm text-[#9AA2A6]">No subjects yet — add them in the working-groups section.</p>
        ) : null}
      </div>

      {/* Approval queue */}
      <h3 className="mb-2 mt-6 font-semibold text-[#0E151B]">
        Pending requests ({pending.length})
      </h3>
      <ul className="divide-y divide-[#EEF1F2]">
        {pending.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="text-[#1E262C]">
              {nameById.get(r.member_id) ?? r.member_id}
              <span className="text-[#9AA2A6]">
                {" "}· {dayLabel(r.class_day_id)} · {r.from_section} → {r.to_section}
              </span>
            </span>
            <div className="flex items-center gap-2">
              <form action={approveSwitch}>
                <input type="hidden" name="id" value={r.id} />
                <button type="submit" className={smallBtn}>Approve</button>
              </form>
              <form action={denySwitch}>
                <input type="hidden" name="id" value={r.id} />
                <button type="submit" className={deleteBtn}>Deny</button>
              </form>
            </div>
          </li>
        ))}
        {pending.length === 0 ? <li className="py-2 text-[#9AA2A6]">No pending requests.</li> : null}
      </ul>

      {/* Per-day approved summary (the pre-class hand-off) */}
      <h3 className="mb-2 mt-6 font-semibold text-[#0E151B]">Approved switches by class day</h3>
      <div className="flex flex-col gap-3">
        {[...approvedByDay.entries()].map(([dayId, list]) => {
          const intoF1 = list.filter((r) => r.to_section === "F1").length;
          const intoF2 = list.filter((r) => r.to_section === "F2").length;
          return (
            <div key={dayId} className="rounded-xl border border-[#EEF1F2] p-3 text-sm">
              <p className="font-medium text-[#1E262C]">
                {dayLabel(dayId)}
                <span className="ml-2 text-xs text-[#9AA2A6]">→F1: {intoF1} · →F2: {intoF2}</span>
              </p>
              <ul className="mt-1 text-xs text-[#5A656B]">
                {list.map((r) => (
                  <li key={r.id}>
                    {nameById.get(r.member_id) ?? r.member_id} — {r.from_section} → {r.to_section}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
        {approvedByDay.size === 0 ? (
          <p className="text-sm text-[#9AA2A6]">No approved switches yet.</p>
        ) : null}
      </div>
    </CollapsibleSection>
  );
}
