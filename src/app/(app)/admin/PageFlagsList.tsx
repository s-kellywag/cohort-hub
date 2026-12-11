"use client";

import { useMemo, useState } from "react";
import {
  selectAdminPages,
  type AdminPageRow,
  type PageFilter,
  type PageSort,
} from "@/lib/pages";
import { setPageArchived, setPageFlag } from "./flag-actions";

const FILTERS: { value: PageFilter; label: string }[] = [
  { value: "active", label: "All active" },
  { value: "visible", label: "Visible to members" },
  { value: "admins", label: "Admins only" },
  { value: "archived", label: "Archived" },
];

const SORTS: { value: PageSort; label: string }[] = [
  { value: "menu", label: "Menu order" },
  { value: "az", label: "A–Z" },
  { value: "status", label: "Visible first" },
];

const button =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]";
const quietButton =
  "rounded-md border border-[#EEF1F2] px-2 py-1 text-xs text-[#9AA2A6] hover:bg-[#F4F5F6] hover:text-[#5A656B]";

export function PageFlagsList({ rows }: { rows: AdminPageRow[] }) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PageFilter>("active");
  const [sort, setSort] = useState<PageSort>("menu");
  const shown = useMemo(
    () => selectAdminPages(rows, { query, filter, sort }),
    [rows, query, filter, sort],
  );
  const count = (f: PageFilter) => selectAdminPages(rows, { query: "", filter: f, sort: "menu" }).length;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search pages"
          aria-label="Search pages"
          className="w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069] sm:w-56"
        />
        <label className="flex items-center gap-1 text-xs text-[#9AA2A6]">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as PageSort)}
            className="rounded-md border border-[#D6DBDE] bg-white px-2 py-1.5 text-xs text-[#1E262C]"
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter pages">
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
      <ul className="divide-y divide-[#EEF1F2]">
        {shown.map((p) => (
          <li key={p.href} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="text-[#1E262C]">
              {p.icon ? `${p.icon} ` : ""}
              {p.label}
              <span className="ml-2 text-xs text-[#9AA2A6]">{p.href}</span>
            </span>
            <div className="flex items-center gap-2">
              {p.status === "visible" ? (
                <span className="text-xs text-[#023069]">🟢 visible to members</span>
              ) : p.status === "admins" ? (
                <span className="text-xs text-[#9AA2A6]">⚪ admins only</span>
              ) : (
                <span className="text-xs text-[#9AA2A6]">📦 archived</span>
              )}
              {p.status !== "archived" ? (
                <>
                  <form action={setPageFlag}>
                    <input type="hidden" name="key" value={p.href} />
                    <input type="hidden" name="enabled" value={p.status === "visible" ? "false" : "true"} />
                    <button type="submit" className={button}>
                      {p.status === "visible" ? "Hide" : "Show"}
                    </button>
                  </form>
                  <form action={setPageArchived}>
                    <input type="hidden" name="key" value={p.href} />
                    <input type="hidden" name="archived" value="true" />
                    <button type="submit" className={quietButton}>
                      Archive
                    </button>
                  </form>
                </>
              ) : (
                <form action={setPageArchived}>
                  <input type="hidden" name="key" value={p.href} />
                  <input type="hidden" name="archived" value="false" />
                  <button type="submit" className={button}>
                    Restore
                  </button>
                </form>
              )}
            </div>
          </li>
        ))}
        {shown.length === 0 ? (
          <li className="py-3 text-sm text-[#9AA2A6]">No pages match.</li>
        ) : null}
      </ul>
    </div>
  );
}
