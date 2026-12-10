import assert from "node:assert/strict";
import { test } from "node:test";
import {
  nextSessionChip,
  sessionAudienceLine,
  sortTopicsBySoonestSession,
  type ChipSession,
  type NextSessionChip,
} from "./expertise-exchange-ui.ts";

const session = (over: Partial<ChipSession> = {}): ChipSession => ({
  phase: "voting",
  startsAt: null,
  proposedZone: null,
  dates: [],
  ...over,
});

const scheduled = (startsAt: string, zone = "Europe/Paris"): ChipSession =>
  session({ phase: "scheduled", startsAt, proposedZone: zone });

const voting = (open: number, withdrawn = 0): ChipSession =>
  session({
    dates: [
      ...Array.from({ length: open }, () => ({ withdrawn: false })),
      ...Array.from({ length: withdrawn }, () => ({ withdrawn: true })),
    ],
  });

// ---- nextSessionChip ----

test("nextSessionChip: no sessions at all → none", () => {
  assert.deepEqual(nextSessionChip([]), { kind: "none" });
});

test("nextSessionChip: a scheduled session reports its start and zone", () => {
  assert.deepEqual(nextSessionChip([scheduled("2026-08-01T17:00:00Z")]), {
    kind: "scheduled",
    startsAt: "2026-08-01T17:00:00Z",
    proposedZone: "Europe/Paris",
  });
});

test("nextSessionChip: the soonest of several scheduled sessions wins", () => {
  const chip = nextSessionChip([
    scheduled("2026-09-10T09:00:00Z"),
    scheduled("2026-08-02T09:00:00Z"),
    scheduled("2026-08-20T09:00:00Z"),
  ]);
  assert.equal(chip.kind === "scheduled" && chip.startsAt, "2026-08-02T09:00:00Z");
});

test("nextSessionChip: a scheduled session outranks an open vote", () => {
  const chip = nextSessionChip([voting(3), scheduled("2026-08-05T09:00:00Z")]);
  assert.equal(chip.kind, "scheduled");
});

test("nextSessionChip: voting counts only non-withdrawn dates, summed across sessions", () => {
  assert.deepEqual(nextSessionChip([voting(2, 3), voting(1)]), {
    kind: "voting",
    dateCount: 3,
  });
});

test("nextSessionChip: unfiled candidate dates count toward the vote", () => {
  assert.deepEqual(nextSessionChip([], 2), { kind: "voting", dateCount: 2 });
  assert.deepEqual(nextSessionChip([voting(1)], 2), { kind: "voting", dateCount: 3 });
});

test("nextSessionChip: a voting session with no live dates is 'gathering'", () => {
  assert.deepEqual(nextSessionChip([voting(0)]), { kind: "gathering" });
  assert.deepEqual(nextSessionChip([voting(0, 2)]), { kind: "gathering" });
});

test("nextSessionChip: a cancelled session alone is not a commitment", () => {
  assert.deepEqual(nextSessionChip([session({ phase: "cancelled", startsAt: null })]), {
    kind: "none",
  });
});

test("nextSessionChip: a cancelled session never beats a live one", () => {
  const cancelled = session({
    phase: "cancelled",
    startsAt: "2026-07-01T09:00:00Z", // earlier than the scheduled one
    dates: [{ withdrawn: false }],
  });
  const chip = nextSessionChip([cancelled, scheduled("2026-08-05T09:00:00Z")]);
  assert.equal(chip.kind === "scheduled" && chip.startsAt, "2026-08-05T09:00:00Z");
});

test("nextSessionChip: a scheduled session with no start falls through to the vote", () => {
  const chip = nextSessionChip([session({ phase: "scheduled", startsAt: null }), voting(2)]);
  assert.deepEqual(chip, { kind: "voting", dateCount: 2 });
});

// ---- sortTopicsBySoonestSession ----

const topic = (displayTitle: string, nextSession: NextSessionChip) => ({
  displayTitle,
  nextSession,
});

test("sortTopicsBySoonestSession: scheduled, then voting, then gathering, then none", () => {
  const sorted = sortTopicsBySoonestSession([
    topic("D", { kind: "none" }),
    topic("C", { kind: "gathering" }),
    topic("B", { kind: "voting", dateCount: 2 }),
    topic("A", { kind: "scheduled", startsAt: "2026-08-01T09:00:00Z", proposedZone: null }),
  ]);
  assert.deepEqual(
    sorted.map((t) => t.displayTitle),
    ["A", "B", "C", "D"],
  );
});

test("sortTopicsBySoonestSession: scheduled topics order by start time, not title", () => {
  const sorted = sortTopicsBySoonestSession([
    topic("Alpha", { kind: "scheduled", startsAt: "2026-09-01T09:00:00Z", proposedZone: null }),
    topic("Zulu", { kind: "scheduled", startsAt: "2026-08-01T09:00:00Z", proposedZone: null }),
  ]);
  assert.deepEqual(
    sorted.map((t) => t.displayTitle),
    ["Zulu", "Alpha"],
  );
});

test("sortTopicsBySoonestSession: same band and same start → alphabetical", () => {
  const at = "2026-08-01T09:00:00Z";
  const sorted = sortTopicsBySoonestSession([
    topic("Ops", { kind: "scheduled", startsAt: at, proposedZone: null }),
    topic("Finance", { kind: "scheduled", startsAt: at, proposedZone: null }),
    topic("Marketing", { kind: "voting", dateCount: 9 }),
    topic("Accounting", { kind: "voting", dateCount: 1 }),
  ]);
  assert.deepEqual(
    sorted.map((t) => t.displayTitle),
    ["Finance", "Ops", "Accounting", "Marketing"],
  );
});

test("sortTopicsBySoonestSession: does not mutate its input", () => {
  const input = [
    topic("B", { kind: "none" }),
    topic("A", { kind: "scheduled", startsAt: "2026-08-01T09:00:00Z", proposedZone: null }),
  ];
  const sorted = sortTopicsBySoonestSession(input);
  assert.deepEqual(
    input.map((t) => t.displayTitle),
    ["B", "A"],
  );
  assert.notEqual(sorted, input);
});

// ---- sessionAudienceLine ----

test("sessionAudienceLine: counts RSVPs plus experts as the invite list", () => {
  const line = sessionAudienceLine({ going: 4, experts: 2, followers: 0 });
  assert.match(line, /^6 people — 4 who RSVP'd plus 2 experts\.$/);
});

test("sessionAudienceLine: mentions the RSVP nudge only when someone follows", () => {
  assert.ok(
    sessionAudienceLine({ going: 1, experts: 1, followers: 5 }).includes("notified to RSVP"),
  );
  assert.ok(
    !sessionAudienceLine({ going: 1, experts: 1, followers: 0 }).includes("notified to RSVP"),
  );
});

test("sessionAudienceLine: singular/plural agree for one recipient and one expert", () => {
  assert.match(sessionAudienceLine({ going: 0, experts: 1, followers: 0 }), /^1 person — /);
  assert.ok(sessionAudienceLine({ going: 0, experts: 1, followers: 0 }).includes("1 expert."));
  assert.ok(sessionAudienceLine({ going: 0, experts: 2, followers: 0 }).includes("2 experts."));
});

test("sessionAudienceLine: an empty topic still reads as a sentence, not '0 person'", () => {
  assert.match(sessionAudienceLine({ going: 0, experts: 0, followers: 0 }), /^0 people — /);
});

test("sessionAudienceLine: negative counts are clamped rather than rendered", () => {
  assert.match(sessionAudienceLine({ going: -3, experts: 1, followers: 0 }), /^1 person — 0 who/);
});
