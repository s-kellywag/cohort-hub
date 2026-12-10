// Pure validation for the member scheduling profile (timezone, home city,
// working hours). Kept out of the "use server" actions file so it's unit
// testable. The action calls parseSchedulingProfile and persists the result.

export interface SchedulingProfileInput {
  timezone: string;
  home_city: string;
  work_start: string;
  work_end: string;
}

export interface SchedulingProfileValue {
  timezone: string | null;
  home_city: string | null;
  work_start: number | null;
  work_end: number | null;
}

export type ParseResult =
  | { ok: true; value: SchedulingProfileValue }
  | { ok: false; message: string };

/** True if `tz` is a valid IANA timezone the runtime understands. */
export function isValidTimeZone(tz: string): boolean {
  if (!tz) return false;
  try {
    // Throws RangeError for an unknown timezone.
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Parse an hour-of-day field: blank → null, else an integer in [0, 24]. */
function parseHour(raw: string): number | null | "invalid" {
  const s = raw.trim();
  if (s === "") return null;
  if (!/^\d{1,2}$/.test(s)) return "invalid";
  const n = Number.parseInt(s, 10);
  if (n < 0 || n > 24) return "invalid";
  return n;
}

export function parseSchedulingProfile(input: SchedulingProfileInput): ParseResult {
  const tzRaw = input.timezone.trim();
  const timezone = tzRaw === "" ? null : tzRaw;
  if (timezone !== null && !isValidTimeZone(timezone)) {
    return { ok: false, message: "Pick a valid timezone from the list." };
  }

  const home_city = input.home_city.trim().slice(0, 80) || null;

  const start = parseHour(input.work_start);
  const end = parseHour(input.work_end);
  if (start === "invalid" || end === "invalid") {
    return { ok: false, message: "Working hours must be whole hours between 0 and 24." };
  }
  if ((start === null) !== (end === null)) {
    return { ok: false, message: "Set both a start and end hour, or leave both blank." };
  }
  if (start !== null && end !== null && start >= end) {
    return { ok: false, message: "Working-hours start must be before end." };
  }

  return { ok: true, value: { timezone, home_city, work_start: start, work_end: end } };
}
