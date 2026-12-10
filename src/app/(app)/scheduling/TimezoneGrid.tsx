"use client";

import { useMemo, useState } from "react";
import {
  buildDayColumns,
  hourLabel,
  isAvailableHour,
  localHour,
} from "./timezones";

export type Teammate = {
  id: string;
  name: string;
  timezone: string | null;
  homeCity: string | null;
  workStart: number | null;
  workEnd: number | null;
};

function browserTz(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function TimezoneGrid({
  viewerTz,
  teammates,
}: {
  viewerTz: string;
  teammates: Teammate[];
}) {
  const [dayOffset, setDayOffset] = useState(0);
  const [now] = useState(() => new Date());
  // Drag selection over column indices.
  const [anchor, setAnchor] = useState<number | null>(null);
  const [range, setRange] = useState<[number, number] | null>(null);
  const [dragging, setDragging] = useState(false);

  const effectiveTz = viewerTz || browserTz();
  const withTz = teammates.filter((t) => t.timezone);

  const columns = useMemo(
    () => buildDayColumns(effectiveTz, now, dayOffset),
    [effectiveTz, now, dayOffset],
  );

  // Columns where every teammate (with a timezone set) is within their hours.
  const allFree = useMemo(
    () =>
      columns.map((c) =>
        withTz.length > 0 &&
        withTz.every((t) =>
          isAvailableHour(localHour(t.timezone!, c), t.workStart, t.workEnd),
        ),
      ),
    [columns, withTz],
  );

  function selectTo(i: number) {
    if (anchor === null) return;
    setRange([Math.min(anchor, i), Math.max(anchor, i)]);
  }

  if (withTz.length === 0) {
    return (
      <p className="text-sm text-[#9AA2A6]">
        No teammates have set a timezone yet — once they do, their local times
        appear here.
      </p>
    );
  }

  const selected = (i: number) => range !== null && i >= range[0] && i <= range[1];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-[#9AA2A6]">
          Anchored to your day in{" "}
          <span className="font-medium text-[#5A656B]">{effectiveTz.replace(/_/g, " ")}</span>.
          Green = everyone&apos;s available. Drag across the grid to compare a time.
        </p>
        <div className="flex items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => setDayOffset((d) => d - 1)}
            className="rounded-md border border-[#D6DBDE] px-2 py-1 hover:bg-[#F4F6F7]"
            aria-label="Previous day"
          >
            ‹
          </button>
          <span className="w-16 text-center text-[#5A656B]">
            {dayOffset === 0 ? "Today" : dayOffset > 0 ? `+${dayOffset}d` : `${dayOffset}d`}
          </span>
          <button
            type="button"
            onClick={() => setDayOffset((d) => d + 1)}
            className="rounded-md border border-[#D6DBDE] px-2 py-1 hover:bg-[#F4F6F7]"
            aria-label="Next day"
          >
            ›
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <div
          className="min-w-[640px] select-none"
          onPointerUp={() => setDragging(false)}
          onPointerLeave={() => setDragging(false)}
        >
          {/* Header: viewer-local hour labels + all-free markers */}
          <div className="flex items-stretch gap-px">
            <div className="w-40 shrink-0" />
            {columns.map((c, i) => (
              <div
                key={i}
                className={`flex-1 text-center text-[9px] leading-tight ${
                  allFree[i] ? "font-semibold text-[#023069]" : "text-[#9AA2A6]"
                }`}
              >
                {i % 2 === 0 ? hourLabel(localHour(effectiveTz, c)) : ""}
              </div>
            ))}
          </div>

          {/* One row per teammate */}
          {withTz.map((t) => (
            <div key={t.id} className="mt-1 flex items-stretch gap-px">
              <div className="w-40 shrink-0 pr-2 text-xs">
                <div className="truncate font-medium text-[#1E262C]">{t.name}</div>
                <div className="truncate text-[10px] text-[#9AA2A6]">
                  {t.homeCity ? `${t.homeCity} · ` : ""}
                  {t.timezone!.replace(/_/g, " ")}
                </div>
              </div>
              {columns.map((c, i) => {
                const h = localHour(t.timezone!, c);
                const free = isAvailableHour(h, t.workStart, t.workEnd);
                return (
                  <button
                    key={i}
                    type="button"
                    onPointerDown={() => {
                      setAnchor(i);
                      setRange([i, i]);
                      setDragging(true);
                    }}
                    onPointerEnter={() => {
                      if (dragging) selectTo(i);
                    }}
                    aria-label={`${t.name} ${hourLabel(h)}`}
                    className={`flex-1 border-y py-1.5 text-center text-[10px] tabular-nums ${
                      free ? "bg-[#E7EDF1] text-[#023069]" : "bg-[#F7F7F8] text-[#B6BCBE]"
                    } ${selected(i) ? "ring-1 ring-inset ring-[#023069]" : "border-transparent"}`}
                  >
                    {h}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* Selection summary */}
      {range ? (
        <div className="rounded-xl border border-[#E5E9EB] bg-[#FAFAFB] p-3 text-xs">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-medium text-[#1E262C]">Selected time, per person</span>
            <button
              type="button"
              onClick={() => {
                setRange(null);
                setAnchor(null);
              }}
              className="text-[#9AA2A6] hover:text-[#5A656B]"
            >
              Clear
            </button>
          </div>
          <ul className="flex flex-col gap-0.5">
            {withTz.map((t) => {
              const startH = localHour(t.timezone!, columns[range[0]]);
              // end is exclusive: the hour after the last selected column
              const endIdx = Math.min(range[1] + 1, columns.length - 1);
              const endH = localHour(t.timezone!, columns[endIdx]);
              const ok =
                isAvailableHour(startH, t.workStart, t.workEnd);
              return (
                <li key={t.id} className="flex justify-between">
                  <span className="text-[#5A656B]">{t.name}</span>
                  <span className={ok ? "text-[#023069]" : "text-[#B07A12]"}>
                    {hourLabel(startH)} – {hourLabel(endH)}
                    {ok ? "" : " (outside hours)"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
