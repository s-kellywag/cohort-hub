// Pure timezone math for the meeting scheduler (World Time Buddy-style grid).
// Intl-based, no dependencies — works in both the browser and node:test.

/**
 * Offset of `timeZone` from UTC, in minutes, at a given instant (DST-aware).
 * Positive = ahead of UTC (e.g. Asia/Singapore → +480).
 */
export function tzOffsetMinutes(timeZone: string, instant: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const parts: Record<string, number> = {};
  for (const p of dtf.formatToParts(instant)) {
    if (p.type !== "literal") parts[p.type] = Number(p.value);
  }
  // Interpret the wall-clock reading as if it were UTC, then compare.
  const asUTC = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour % 24,
    parts.minute,
    parts.second,
  );
  return Math.round((asUTC - instant.getTime()) / 60000);
}

/** Local hour-of-day (0–23) in `timeZone` at the given instant. */
export function localHour(timeZone: string, instant: Date): number {
  const h = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "2-digit",
    hour12: false,
  }).formatToParts(instant).find((p) => p.type === "hour")?.value;
  const n = Number(h ?? "0");
  return n % 24; // some runtimes report midnight as "24"
}

/**
 * 24 absolute instants, one per hour, anchored to midnight of the viewer's
 * local day (optionally `dayOffset` days from `now`). Stepping by absolute
 * hours keeps every teammate's column aligned to the same moment in time.
 */
export function buildDayColumns(
  viewerTz: string,
  now: Date,
  dayOffset = 0,
): Date[] {
  const ymd: Record<string, number> = {};
  for (const p of new Intl.DateTimeFormat("en-CA", {
    timeZone: viewerTz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now)) {
    if (p.type !== "literal") ymd[p.type] = Number(p.value);
  }
  // Midnight wall-clock in viewerTz, converted to an absolute instant.
  const guess = Date.UTC(ymd.year, ymd.month - 1, ymd.day + dayOffset, 0, 0, 0);
  const offset = tzOffsetMinutes(viewerTz, new Date(guess));
  const midnight = guess - offset * 60000;
  return Array.from({ length: 24 }, (_, i) => new Date(midnight + i * 3600_000));
}

/**
 * Whether `hour` falls in a member's available window. Uses their explicit
 * working hours if set, otherwise a reasonable default of 08:00–22:00.
 */
export function isAvailableHour(
  hour: number,
  workStart: number | null,
  workEnd: number | null,
): boolean {
  const start = workStart ?? 8;
  const end = workEnd ?? 22;
  return hour >= start && hour < end;
}

/** Format an hour-of-day (0–23) as a short label like "9am" / "11pm" / "12pm". */
export function hourLabel(hour: number): string {
  const h = ((hour % 24) + 24) % 24;
  if (h === 0) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}
