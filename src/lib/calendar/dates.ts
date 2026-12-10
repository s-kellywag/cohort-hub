// Pure date helpers for the calendar. Extracted from ./index.ts because that
// file imports "server-only" (throws if imported into a test), and these are
// plain, deterministic functions worth testing on their own.

/** Add `days` to a YYYY-MM-DD date (UTC), returning YYYY-MM-DD. */
export function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * The Monday–Sunday week containing `now` (local time), as a start/end Date pair
 * spanning 00:00:00.000 Monday to 23:59:59.999 Sunday. `now` is injectable so
 * the result is testable; it defaults to the current time.
 */
export function currentWeekRange(now: Date = new Date()): { start: Date; end: Date } {
  const day = now.getDay(); // 0=Sun..6=Sat
  const mondayOffset = day === 0 ? -6 : 1 - day;
  const start = new Date(now);
  start.setDate(now.getDate() + mondayOffset);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(start.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}
