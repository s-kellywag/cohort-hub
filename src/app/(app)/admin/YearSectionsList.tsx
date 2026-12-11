"use client";

import { useMemo, useState } from "react";
import { matchesSectionFilter, type SectionFilter, type YearSection } from "@/lib/sections";
import { setMemberYearSection } from "./switch-actions";

export interface YearSectionRow {
  id: string;
  label: string;
  email: string;
  section: YearSection;
}

const FILTERS: { value: SectionFilter; label: string }[] = [
  { value: "all", label: "Everyone" },
  { value: "F1", label: "F1" },
  { value: "F2", label: "F2" },
  { value: "unset", label: "Not set" },
  { value: "mixed", label: "Mixed" },
];

const selectCls = "rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-xs text-[#0E151B]";
const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";

export function YearSectionsList({ rows }: { rows: YearSectionRow[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SectionFilter>("all");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        matchesSectionFilter(r.section, filter) &&
        (!q || r.label.toLowerCase().includes(q) || r.email.toLowerCase().includes(q)),
    );
  }, [rows, query, filter]);
  const count = (f: SectionFilter) => rows.filter((r) => matchesSectionFilter(r.section, f)).length;

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search members"
        aria-label="Search members"
        className="w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069] sm:w-64"
      />
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by section">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            type="button"
            aria-pressed={filter === f.value}
            onClick={() => setFilter(f.value)}
            className={
              filter === f.value
                ? "rounded-full bg-[#023069] px-3 py-1 text-xs font-semibold text-white"
                : "rounded-full border border-[#D6DBDE] px-3 py-1 text-xs text-[#5A656B] hover:bg-[#F4F5F6]"
            }
          >
            {f.label} ({count(f.value)})
          </button>
        ))}
      </div>
      <ul className="divide-y divide-[#F4F6F7]">
        {shown.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
            <span className="truncate text-[#1E262C]">
              {m.label} <span className="text-xs text-[#9AA2A6]">· {m.email}</span>
              {m.section === "mixed" ? (
                <span className="ml-2 rounded-full bg-[#FBF1E2] px-2 py-0.5 text-[10px] font-semibold text-[#B0792E]">
                  mixed: differs by class
                </span>
              ) : null}
            </span>
            <form action={setMemberYearSection} className="flex items-center gap-2">
              <input type="hidden" name="member_id" value={m.id} />
              <select
                name="section"
                defaultValue={m.section === "mixed" ? "" : (m.section ?? "clear")}
                aria-label={`Section for ${m.label}`}
                className={selectCls}
              >
                {m.section === "mixed" ? <option value="">Mixed (unchanged)</option> : null}
                <option value="clear">Not set</option>
                <option value="F1">F1</option>
                <option value="F2">F2</option>
              </select>
              <button type="submit" className={smallBtn}>Save</button>
            </form>
          </li>
        ))}
        {shown.length === 0 ? <li className="py-1.5 text-[#9AA2A6]">No members match.</li> : null}
      </ul>
    </div>
  );
}
