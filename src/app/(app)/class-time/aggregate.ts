// Pure aggregation for class-time polls. No IO / no cross-module imports so
// node:test can load it directly. Times are minutes-of-day; comparisons are done
// in absolute time on a reference date so timezones are handled correctly.

export interface PollConfig {
  tz: string;
  currentStart: string; // 'HH:MM'
  durationMin: number;
  shiftMin: number;
  stepMin: number;
}

export interface PollResponse {
  currentOk: boolean;
  availStart: string | null; // 'HH:MM' local
  availEnd: string | null;
  availTz: string | null;
}

export interface CandidateResult {
  startMin: number; // minutes-of-day in the poll tz
  label: string; // "HH:MM–HH:MM"
  isCurrent: boolean;
  accepts: number;
}

export interface PollSummary {
  total: number;
  currentOkCount: number;
  candidates: CandidateResult[]; // ordered by start time
  recommended: CandidateResult | null; // most-accepted (ties → current, then earliest)
}

export function parseHHMM(s: string): number {
  const [h, m] = s.split(":").map((n) => Number(n));
  return (h || 0) * 60 + (m || 0);
}

function fmt(min: number): string {
  const h = Math.floor(((min % 1440) + 1440) % 1440 / 60);
  const m = (((min % 60) + 60) % 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** UTC offset (minutes) of `tz` at `instant`. Inlined; mirrors the scheduler helper. */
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
  const asUTC = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour % 24, parts.minute, parts.second);
  return Math.round((asUTC - instant.getTime()) / 60000);
}

/** Absolute ms of a wall-clock minute-of-day in `tz` on reference date `ymd`. */
function absMs(tz: string, ymd: string, minuteOfDay: number): number {
  const [y, mo, d] = ymd.split("-").map((n) => Number(n));
  const guess = Date.UTC(y, mo - 1, d, 0, 0, 0) + minuteOfDay * 60000;
  const offset = tzOffsetMinutes(tz, new Date(guess));
  return guess - offset * 60000;
}

function fmtInTz(instantMs: number, tz: string): string {
  const parts: Record<string, string> = {};
  for (const p of new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(instantMs))) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return `${parts.hour}:${parts.minute}`;
}

/** A "HH:MM–HH:MM" label for a window (start in `tzFrom`) expressed in `tzTo`. */
export function windowLabelInTz(
  tzFrom: string,
  startMin: number,
  durationMin: number,
  tzTo: string,
  refDate: string,
): string {
  const s = absMs(tzFrom, refDate, startMin);
  return `${fmtInTz(s, tzTo)}–${fmtInTz(s + durationMin * 60000, tzTo)}`;
}

/** Candidate class start times (minutes-of-day in poll tz): current ± shift, step. */
export function candidateStarts(poll: PollConfig): number[] {
  const current = parseHHMM(poll.currentStart);
  const out: number[] = [];
  for (let off = -poll.shiftMin; off <= poll.shiftMin; off += poll.stepMin) {
    out.push(current + off);
  }
  return out;
}

/**
 * Whether `response` accepts a candidate class starting at `startMin` (poll tz).
 * With an availability window: the whole class must fit inside it (compared in
 * absolute time). Otherwise: only the current window, and only if currentOk.
 */
export function accepts(
  poll: PollConfig,
  response: PollResponse,
  startMin: number,
  refDate: string,
): boolean {
  if (response.availStart && response.availEnd && response.availTz) {
    const cs = absMs(poll.tz, refDate, startMin);
    const ce = cs + poll.durationMin * 60000;
    const as = absMs(response.availTz, refDate, parseHHMM(response.availStart));
    const ae = absMs(response.availTz, refDate, parseHHMM(response.availEnd));
    return cs >= as && ce <= ae;
  }
  return response.currentOk && startMin === parseHHMM(poll.currentStart);
}

export function aggregate(
  poll: PollConfig,
  responses: PollResponse[],
  refDate: string,
): PollSummary {
  const currentMin = parseHHMM(poll.currentStart);
  const candidates: CandidateResult[] = candidateStarts(poll).map((startMin) => ({
    startMin,
    label: `${fmt(startMin)}–${fmt(startMin + poll.durationMin)}`,
    isCurrent: startMin === currentMin,
    accepts: responses.filter((r) => accepts(poll, r, startMin, refDate)).length,
  }));

  // Recommended: most accepted; tie → prefer the current window, then earliest.
  let recommended: CandidateResult | null = null;
  for (const c of candidates) {
    if (
      !recommended ||
      c.accepts > recommended.accepts ||
      (c.accepts === recommended.accepts && c.isCurrent && !recommended.isCurrent)
    ) {
      recommended = c;
    }
  }

  return {
    total: responses.length,
    currentOkCount: responses.filter((r) => r.currentOk).length,
    candidates,
    recommended,
  };
}
