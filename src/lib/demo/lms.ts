/**
 * A made-up LMS calendar feed for DEMO_MODE, as ICS text, so the real ICS
 * parser and calendar code run end to end without any network call.
 */
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function demoLmsIcs(now: Date = new Date()): string {
  const base = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Demo LMS//EN"];
  const add = (uid: string, title: string, dayOffset: number, hour: number, hours: number, location: string) => {
    const start = new Date(base);
    start.setUTCDate(start.getUTCDate() + dayOffset);
    start.setUTCHours(hour);
    const end = new Date(start.getTime() + hours * 3_600_000);
    lines.push("BEGIN:VEVENT", `UID:${uid}@lms.example`, `DTSTAMP:${stamp(base)}`, `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`, `SUMMARY:${title}`, `LOCATION:${location}`, "END:VEVENT");
  };
  for (let week = -2; week <= 8; week++) {
    add(`live-a-${week}`, "Live session: Module A", week * 7 + 1, 14, 2, "Online classroom");
    add(`live-b-${week}`, "Live session: Module B", week * 7 + 3, 15, 2, "Online classroom");
  }
  add("assignment-1", "Individual assignment due", 9, 21, 1, "Upload on the LMS");
  add("team-1", "Team project check-in", 15, 16, 1, "Online classroom");
  lines.push("END:VCALENDAR");
  return lines.join("\r\n");
}
