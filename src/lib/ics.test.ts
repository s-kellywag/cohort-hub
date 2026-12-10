import assert from "node:assert/strict";
import { test } from "node:test";
import { buildIcs, type IcsEvent } from "./ics.ts";

const STAMP = "2026-06-15T09:30:00Z";

function lines(ics: string): string[] {
  return ics.split("\r\n");
}

test("uses CRLF line endings and a trailing CRLF", () => {
  const ics = buildIcs("Cal", [], STAMP);
  assert.ok(ics.includes("\r\n"));
  assert.ok(ics.endsWith("\r\n"));
  assert.ok(!ics.includes("\n\n")); // no bare LF doubling
});

test("wraps events in a VCALENDAR with required headers", () => {
  const l = lines(buildIcs("My Cal", [], STAMP));
  assert.equal(l[0], "BEGIN:VCALENDAR");
  assert.ok(l.includes("VERSION:2.0"));
  assert.ok(l.includes("X-WR-CALNAME:My Cal"));
  assert.ok(l.includes("END:VCALENDAR"));
});

test("all-day event emits VALUE=DATE start/end without time", () => {
  const e: IcsEvent = {
    uid: "u1",
    title: "Residential",
    start: "2026-07-01",
    end: "2026-07-05",
    allDay: true,
  };
  const l = lines(buildIcs("Cal", [e], STAMP));
  assert.ok(l.includes("DTSTART;VALUE=DATE:20260701"));
  assert.ok(l.includes("DTEND;VALUE=DATE:20260705"));
});

test("timed event emits UTC basic-format start/end", () => {
  const e: IcsEvent = {
    uid: "u2",
    title: "Call",
    start: "2026-07-01T13:00:00Z",
    end: "2026-07-01T14:00:00Z",
    allDay: false,
  };
  const l = lines(buildIcs("Cal", [e], STAMP));
  assert.ok(l.includes("DTSTART:20260701T130000Z"));
  assert.ok(l.includes("DTEND:20260701T140000Z"));
});

test("escapes RFC 5545 special characters in text fields", () => {
  const e: IcsEvent = {
    uid: "u3",
    title: "A; B, C\\D\nE",
    start: "2026-07-01",
    allDay: true,
    location: "Room; 1",
    description: "line1\nline2",
  };
  const l = lines(buildIcs("Cal", [e], STAMP));
  assert.ok(l.includes("SUMMARY:A\\; B\\, C\\\\D\\nE"));
  assert.ok(l.includes("LOCATION:Room\\; 1"));
  assert.ok(l.includes("DESCRIPTION:line1\\nline2"));
});

test("omits optional fields when absent", () => {
  const e: IcsEvent = { uid: "u4", title: "Bare", start: "2026-07-01", allDay: true };
  const ics = buildIcs("Cal", [e], STAMP);
  assert.ok(!ics.includes("LOCATION:"));
  assert.ok(!ics.includes("DESCRIPTION:"));
  assert.ok(!ics.includes("DTEND")); // no end given
});

test("stamps every event with the provided DTSTAMP", () => {
  const e: IcsEvent = { uid: "u5", title: "X", start: "2026-07-01", allDay: true };
  assert.ok(buildIcs("Cal", [e], STAMP).includes("DTSTAMP:20260615T093000Z"));
});

test("emits ORGANIZER and ATTENDEE lines for a meeting", () => {
  const e: IcsEvent = {
    uid: "m1",
    title: "Team sync",
    start: "2026-07-01T13:00:00Z",
    end: "2026-07-01T14:00:00Z",
    allDay: false,
    organizer: { name: "Pat Example", email: "pat.example@cohort.example" },
    attendees: [
      { name: "Sam Sample", email: "sam.sample@cohort.example" },
      { name: "Ada Lovelace", email: "ada.lovelace@cohort.example" },
    ],
  };
  const ics = buildIcs("Cal", [e], STAMP);
  // Unfold (RFC 5545 §3.1) before matching logical lines — long ATTENDEE lines fold.
  const unfolded = ics.replace(/\r\n /g, "");
  assert.ok(unfolded.includes('ORGANIZER;CN="Pat Example":mailto:pat.example@cohort.example'));
  assert.ok(
    unfolded.includes(
      'ATTENDEE;CN="Sam Sample";ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:sam.sample@cohort.example',
    ),
  );
  // both attendees present
  assert.equal((unfolded.match(/ATTENDEE;/g) ?? []).length, 2);
});

test("no ORGANIZER/ATTENDEE lines when not provided (feed unchanged)", () => {
  const e: IcsEvent = { uid: "u", title: "Plain", start: "2026-07-01", allDay: true };
  const ics = buildIcs("Cal", [e], STAMP);
  assert.ok(!ics.includes("ORGANIZER"));
  assert.ok(!ics.includes("ATTENDEE"));
});

test("folds lines longer than 75 octets with a leading-space continuation", () => {
  const longTitle = "X".repeat(200);
  const ics = buildIcs("Cal", [{ uid: "u", title: longTitle, start: "2026-07-01", allDay: true }], STAMP);
  for (const line of ics.split("\r\n")) {
    // every physical line must be ≤75 octets
    assert.ok(new TextEncoder().encode(line).length <= 75, `line too long: ${line.length}`);
  }
  // continuation lines begin with a space
  assert.ok(ics.includes("\r\n "));
});

test("does not split a multibyte character across a fold", () => {
  // 40 × "é" (2 bytes each = 80 bytes) forces a fold; each line must stay valid UTF-8.
  const ics = buildIcs("Cal", [{ uid: "u", title: "é".repeat(40), start: "2026-07-01", allDay: true }], STAMP);
  // Re-joining the unfolded value should round-trip without replacement chars.
  assert.ok(!ics.includes("�"));
});


// ---- method + SEQUENCE + STATUS (session invites) ----

test("defaults to METHOD:PUBLISH (backward compatible)", () => {
  const l = lines(buildIcs("Cal", [], STAMP));
  assert.ok(l.includes("METHOD:PUBLISH"));
});

test("emits METHOD:REQUEST and METHOD:CANCEL when asked", () => {
  assert.ok(lines(buildIcs("Cal", [], STAMP, "REQUEST")).includes("METHOD:REQUEST"));
  assert.ok(lines(buildIcs("Cal", [], STAMP, "CANCEL")).includes("METHOD:CANCEL"));
});

test("emits SEQUENCE and STATUS only when set", () => {
  const withMeta: IcsEvent = {
    uid: "s1",
    title: "Session",
    start: "2026-08-01T10:00:00Z",
    end: "2026-08-01T11:00:00Z",
    allDay: false,
    sequence: 3,
    status: "CANCELLED",
  };
  const l = lines(buildIcs("Cal", [withMeta], STAMP, "CANCEL"));
  assert.ok(l.includes("SEQUENCE:3"));
  assert.ok(l.includes("STATUS:CANCELLED"));

  // A plain event (no sequence/status) emits neither.
  const plain: IcsEvent = { uid: "p", title: "T", start: "2026-08-01T10:00:00Z", allDay: false };
  const lp = lines(buildIcs("Cal", [plain], STAMP));
  assert.ok(!lp.some((x) => x.startsWith("SEQUENCE:")));
  assert.ok(!lp.some((x) => x.startsWith("STATUS:")));
});

test("SEQUENCE:0 is emitted (an explicit zero, not omitted)", () => {
  const e: IcsEvent = { uid: "z", title: "T", start: "2026-08-01T10:00:00Z", allDay: false, sequence: 0 };
  assert.ok(lines(buildIcs("Cal", [e], STAMP, "REQUEST")).includes("SEQUENCE:0"));
});
