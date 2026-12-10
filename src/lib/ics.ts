/**
 * Minimal RFC 5545 iCalendar serializer for the cohort event subscribe feed.
 * No deps; emits CRLF-delimited VCALENDAR text that Apple/Outlook/Google accept.
 */
export interface IcsEvent {
  uid: string;
  title: string;
  /** ISO timestamp, or YYYY-MM-DD when allDay. */
  start: string;
  /** ISO timestamp, or YYYY-MM-DD (exclusive) when allDay. */
  end?: string;
  allDay: boolean;
  location?: string;
  description?: string;
  /** Optional meeting organizer (emits an ORGANIZER line). */
  organizer?: { name?: string; email: string };
  /** Optional attendees (emits one ATTENDEE line each). */
  attendees?: { name?: string; email: string }[];
  /**
   * iCalendar SEQUENCE — a revision counter. A later invite with the same UID
   * and a higher SEQUENCE supersedes the earlier one in Apple/Outlook/Google.
   */
  sequence?: number;
  /** VEVENT STATUS — set "CANCELLED" on a cancellation so clients remove it. */
  status?: "CONFIRMED" | "CANCELLED";
}

/** iCalendar transport method. PUBLISH = a feed; REQUEST/CANCEL = an invite. */
export type IcsMethod = "PUBLISH" | "REQUEST" | "CANCEL";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** ISO → UTC basic format: YYYYMMDDTHHMMSSZ */
function fmtUtc(iso: string): string {
  const d = new Date(iso);
  return (
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}` +
    `T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`
  );
}

/** YYYY-MM-DD → YYYYMMDD (for all-day VALUE=DATE). */
function fmtDate(dateStr: string): string {
  return dateStr.replace(/-/g, "").slice(0, 8);
}

/** Escape per RFC 5545 text rules. */
function esc(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** Quote a parameter value (e.g. CN). Strip embedded quotes, which can't be escaped. */
function param(value: string): string {
  return `"${value.replace(/"/g, "")}"`;
}

/**
 * Fold a content line to ≤75 octets per RFC 5545 §3.1: continuation lines are
 * prefixed with a single space. Breaks only on codepoint boundaries so multibyte
 * characters are never split.
 */
function foldLine(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const chunks: string[] = [];
  let cur = "";
  let curBytes = 0;
  let first = true;
  for (const ch of line) {
    const chBytes = enc.encode(ch).length;
    const limit = first ? 75 : 74; // continuation lines carry a leading space (1 octet)
    if (curBytes + chBytes > limit) {
      chunks.push(cur);
      cur = ch;
      curBytes = chBytes;
      first = false;
    } else {
      cur += ch;
      curBytes += chBytes;
    }
  }
  chunks.push(cur);
  return chunks.join("\r\n ");
}

/** Build an ORGANIZER/ATTENDEE-style CAL-ADDRESS line. */
function personLine(
  prop: "ORGANIZER" | "ATTENDEE",
  person: { name?: string; email: string },
  params = "",
): string {
  const cn = person.name ? `;CN=${param(person.name)}` : "";
  return `${prop}${cn}${params}:mailto:${person.email}`;
}

export function buildIcs(
  calendarName: string,
  events: IcsEvent[],
  stampIso: string,
  method: IcsMethod = "PUBLISH",
): string {
  const stamp = fmtUtc(stampIso);
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Cohort Hub//EN",
    "CALSCALE:GREGORIAN",
    `METHOD:${method}`,
    `X-WR-CALNAME:${esc(calendarName)}`,
  ];

  for (const e of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${e.uid}`);
    lines.push(`DTSTAMP:${stamp}`);
    if (typeof e.sequence === "number") lines.push(`SEQUENCE:${e.sequence}`);
    if (e.allDay) {
      lines.push(`DTSTART;VALUE=DATE:${fmtDate(e.start)}`);
      if (e.end) lines.push(`DTEND;VALUE=DATE:${fmtDate(e.end)}`);
    } else {
      lines.push(`DTSTART:${fmtUtc(e.start)}`);
      if (e.end) lines.push(`DTEND:${fmtUtc(e.end)}`);
    }
    lines.push(`SUMMARY:${esc(e.title)}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.description) lines.push(`DESCRIPTION:${esc(e.description)}`);
    if (e.status) lines.push(`STATUS:${e.status}`);
    if (e.organizer) lines.push(personLine("ORGANIZER", e.organizer));
    for (const a of e.attendees ?? []) {
      lines.push(
        personLine("ATTENDEE", a, ";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE"),
      );
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
