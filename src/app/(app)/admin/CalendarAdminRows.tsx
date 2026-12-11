import type { KeyDateRow, ResidentialRow } from "@/lib/db/types";
import { AudienceSelect } from "@/components/AudienceSelect";
import { deleteKeyDate, deleteResidential, updateKeyDate, updateResidential } from "./actions";

const inputCls =
  "w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";
const saveBtn =
  "self-end rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]";
const editSummary = "select-none text-xs font-semibold text-[#023069] hover:text-[#02214A]";
const deleteBtn = "text-xs text-[#C0392B] hover:text-[#a32f22]";

/** One trip (a residential week); the row toggles an inline Edit form (Delete is a button
 * inside <summary>, which browsers activate without toggling). Edits keep stays/events/RSVPs attached. */
export function ResidentialAdminRow({ r }: { r: ResidentialRow }) {
  return (
    <li className="py-2 text-sm">
      <details className="group/res">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <span className="text-[#1E262C]">
            🏫 {r.name}
            {r.location ? <span className="text-[#9AA2A6]"> · {r.location}</span> : null}
            {r.cohort_id === null ? <span className="ml-1 rounded bg-[#E7EDF1] px-1.5 text-[11px] font-semibold text-[#023069]">All cohorts</span> : null}
            <span className="text-[#9AA2A6]"> · {r.start_date} → {r.end_date}</span>
          </span>
          <span className="flex items-center gap-3">
            <span className={editSummary}>
              <span className="group-open/res:hidden">Edit</span>
              <span className="hidden group-open/res:inline">Close</span>
            </span>
            <form action={deleteResidential}>
              <input type="hidden" name="id" value={r.id} />
              <button type="submit" className={deleteBtn}>Delete</button>
            </form>
          </span>
        </summary>
        <form action={updateResidential} className="mt-3 grid gap-3 rounded-xl bg-[#F7F8F9] p-3 sm:grid-cols-2 lg:grid-cols-5">
          <input type="hidden" name="id" value={r.id} />
          <label className="text-xs text-[#5A656B]">
            Name
            <input name="name" required defaultValue={r.name} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            Location
            <input name="location" defaultValue={r.location ?? ""} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            Start
            <input name="start_date" type="date" required defaultValue={r.start_date} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            End
            <input name="end_date" type="date" required defaultValue={r.end_date} className={`mt-1 ${inputCls}`} />
          </label>
          <AudienceSelect all={r.cohort_id === null} />
          <button type="submit" className={saveBtn}>Save changes</button>
        </form>
      </details>
    </li>
  );
}

/** One key date with an inline Edit form. */
export function KeyDateAdminRow({ d }: { d: KeyDateRow }) {
  return (
    <li className="py-2 text-sm">
      <details className="group/kd">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
          <span className="text-[#1E262C]">
            <span className="text-[#5A656B]">{d.date}</span> · {d.is_residential ? "🏫 " : ""}
            {d.title}
            {d.course ? <span className="text-[#9AA2A6]"> · {d.course}</span> : null}
            {d.type ? <span className="text-[#9AA2A6]"> · {d.type}</span> : null}
            {d.cohort_id === null ? <span className="ml-1 rounded bg-[#E7EDF1] px-1.5 text-[11px] font-semibold text-[#023069]">All cohorts</span> : null}
          </span>
          <span className="flex items-center gap-3">
            <span className={editSummary}>
              <span className="group-open/kd:hidden">Edit</span>
              <span className="hidden group-open/kd:inline">Close</span>
            </span>
            <form action={deleteKeyDate}>
              <input type="hidden" name="id" value={d.id} />
              <button type="submit" className={deleteBtn}>Delete</button>
            </form>
          </span>
        </summary>
        <form action={updateKeyDate} className="mt-3 grid gap-3 rounded-xl bg-[#F7F8F9] p-3 sm:grid-cols-2 lg:grid-cols-6">
          <input type="hidden" name="id" value={d.id} />
          <label className="text-xs text-[#5A656B] lg:col-span-2">
            Title
            <input name="title" required defaultValue={d.title} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            Course
            <input name="course" defaultValue={d.course ?? ""} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            Type
            <input name="type" defaultValue={d.type ?? ""} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-xs text-[#5A656B]">
            Date
            <input name="date" type="date" required defaultValue={d.date} className={`mt-1 ${inputCls}`} />
          </label>
          <div className="flex items-end justify-between gap-2">
            <label className="flex items-center gap-2 pb-2 text-xs text-[#5A656B]">
              <input type="checkbox" name="is_residential" defaultChecked={d.is_residential} /> Residential
            </label>
            <AudienceSelect all={d.cohort_id === null} />
            <button type="submit" className={saveBtn}>Save</button>
          </div>
        </form>
      </details>
    </li>
  );
}
