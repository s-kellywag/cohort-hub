// Pure eligibility/deadline logic for class-timeslot switching. No IO and no
// cross-module imports, so node:test can load it directly.

export type Section = "F1" | "F2";

export function oppositeSection(s: Section): Section {
  return s === "F1" ? "F2" : "F1";
}

/**
 * UTC offset (minutes) of `tz` at `instant` — same technique as the scheduler's
 * tz helper, inlined here to keep this module dependency-free for unit testing.
 */
function tzOffsetMinutes(tz: string, instant: Date): number {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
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

/** Absolute ms of the earlier (F1) session start for a class date in `tz`. */
export function earlierSessionStartMs(
  dateYmd: string,
  anchorHHMM: string,
  tz: string,
): number {
  const [h, m] = anchorHHMM.split(":").map((n) => Number(n));
  const [y, mo, d] = dateYmd.split("-").map((n) => Number(n));
  const guess = Date.UTC(y, mo - 1, d, h || 0, m || 0, 0);
  const offset = tzOffsetMinutes(tz, new Date(guess));
  return guess - offset * 60000;
}

/** Request deadline: 24h before the earlier session start. */
export function switchDeadlineMs(dateYmd: string, anchorHHMM: string, tz: string): number {
  return earlierSessionStartMs(dateYmd, anchorHHMM, tz) - 24 * 3600_000;
}

export interface EligibilityInput {
  switchEnabled: boolean;
  nowMs: number;
  deadlineMs: number;
  allowanceLeft: number;
  capacityLeft: number;
}

export type Eligibility = { ok: true } | { ok: false; reason: string };

/** Whether a member may request this switch right now (server re-checks before insert). */
export function canRequestSwitch(i: EligibilityInput): Eligibility {
  if (!i.switchEnabled) return { ok: false, reason: "Switching isn't open for this subject." };
  if (i.nowMs > i.deadlineMs) {
    return { ok: false, reason: "The deadline (24h before the earlier class) has passed." };
  }
  if (i.allowanceLeft <= 0) {
    return { ok: false, reason: "You've used all your switches for this subject." };
  }
  if (i.capacityLeft <= 0) return { ok: false, reason: "That class timeslot is full." };
  return { ok: true };
}
