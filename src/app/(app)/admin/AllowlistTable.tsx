"use client";

import { useMemo, useState } from "react";
import { setAllowlistStatus } from "./actions";
import {
  selectAllowlistRows,
  type AllowlistSortKey,
  type AllowlistViewRow,
  type SortDir,
} from "./allowlist-view";

type Row = AllowlistViewRow;
type SortKey = AllowlistSortKey;

const COLUMNS: { key: SortKey; label: string }[] = [
  { key: "email", label: "Email" },
  { key: "cohort", label: "Cohort" },
  { key: "role", label: "Role" },
  { key: "status", label: "Status" },
  { key: "created_at", label: "Added" },
];

export function AllowlistTable({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [cohort, setCohort] = useState("");
  const cohorts = useMemo(() => [...new Set(rows.map((r) => r.cohort ?? "").filter(Boolean))].sort(), [rows]);
  // Default matches the server order: oldest invites first.
  const [sortKey, setSortKey] = useState<SortKey>("created_at");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  function toggleSort(key: SortKey) {
    if (key === sortKey) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  }

  const visible = useMemo(
    () => selectAllowlistRows(rows, { query, sortKey, sortDir, cohort }),
    [rows, query, sortKey, sortDir, cohort],
  );

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
      {cohorts.length > 1 ? (
        <select
          value={cohort}
          onChange={(e) => setCohort(e.target.value)}
          aria-label="Filter the allowlist by cohort"
          className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
        >
          <option value="">All cohorts</option>
          {cohorts.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      ) : null}
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search the allowlist by email, cohort, role, or status"
        placeholder="Search by email, cohort, role, or status…"
        className="w-full max-w-sm rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069] sm:w-72"
      />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-[#9AA2A6]">
            <tr className="border-b border-[#EEF1F2]">
              {COLUMNS.map((col) => {
                const active = sortKey === col.key;
                return (
                  <th
                    key={col.key}
                    aria-sort={active ? (sortDir === "asc" ? "ascending" : "descending") : "none"}
                    className="py-2 pr-4 font-medium"
                  >
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      aria-label={`Sort by ${col.label}${
                        active ? `, currently ${sortDir === "asc" ? "ascending" : "descending"}` : ""
                      }`}
                      className="flex items-center gap-1 font-medium hover:text-[#5A656B]"
                    >
                      {col.label}
                      <span aria-hidden className="text-[10px]">
                        {active ? (sortDir === "asc" ? "▲" : "▼") : "↕"}
                      </span>
                    </button>
                  </th>
                );
              })}
              <th className="py-2 font-medium">Action</th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => (
              <tr key={row.email} className="border-b border-[#EEF1F2]">
                <td className="py-2 pr-4 text-[#1E262C]">{row.email}</td>
                <td className="py-2 pr-4 text-[#5A656B]">{row.cohort ?? "—"}</td>
                <td className="py-2 pr-4 text-[#5A656B]">{row.role}</td>
                <td className="py-2 pr-4">
                  {row.status === "active" ? (
                    <span className="text-[#023069]">🟢 active</span>
                  ) : (
                    <span className="text-[#9AA2A6]">⚪ revoked</span>
                  )}
                </td>
                <td className="py-2 pr-4 text-[#9AA2A6]">
                  {row.created_at.slice(0, 10)}
                </td>
                <td className="py-2">
                  <form action={setAllowlistStatus}>
                    <input type="hidden" name="email" value={row.email} />
                    <input
                      type="hidden"
                      name="status"
                      value={row.status === "active" ? "revoked" : "active"}
                    />
                    <button
                      type="submit"
                      aria-label={`${row.status === "active" ? "Revoke" : "Reactivate"} ${row.email}`}
                      className="rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
                    >
                      {row.status === "active" ? "Revoke" : "Reactivate"}
                    </button>
                  </form>
                </td>
              </tr>
            ))}
            {visible.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-3 text-[#9AA2A6]">
                  {rows.length === 0
                    ? "No allowlist entries yet."
                    : "No entries match your search or cohort filter."}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    </div>
  );
}
