import assert from "node:assert/strict";
import { test } from "node:test";
import {
  accepts,
  aggregate,
  candidateStarts,
  type PollConfig,
  type PollResponse,
} from "./aggregate.ts";

const REF = "2026-06-24"; // a Wednesday; CEST (UTC+2) in summer
const poll: PollConfig = {
  tz: "Europe/Paris",
  currentStart: "09:00",
  durationMin: 120,
  shiftMin: 180,
  stepMin: 30,
};

test("candidateStarts spans current ± shift at the step", () => {
  const c = candidateStarts(poll);
  assert.equal(c[0], 6 * 60); // 09:00 − 3h = 06:00
  assert.equal(c[c.length - 1], 12 * 60); // 09:00 + 3h = 12:00
  assert.equal(c.length, 13); // 6h span / 30min + 1
  assert.ok(c.includes(9 * 60));
});

test("no availability + currentOk accepts only the current window", () => {
  const r: PollResponse = { currentOk: true, availStart: null, availEnd: null, availTz: null };
  assert.equal(accepts(poll, r, 9 * 60, REF), true); // current 09:00
  assert.equal(accepts(poll, r, 10 * 60, REF), false); // a different window
});

test("no availability + not currentOk accepts nothing", () => {
  const r: PollResponse = { currentOk: false, availStart: null, availEnd: null, availTz: null };
  assert.equal(accepts(poll, r, 9 * 60, REF), false);
});

test("same-tz availability accepts windows that fit fully inside it", () => {
  // Available 08:00–13:00 Paris → a 2h class fits for starts 08:00..11:00.
  const r: PollResponse = { currentOk: false, availStart: "08:00", availEnd: "13:00", availTz: "Europe/Paris" };
  assert.equal(accepts(poll, r, 8 * 60, REF), true); // 08:00–10:00 fits
  assert.equal(accepts(poll, r, 11 * 60, REF), true); // 11:00–13:00 fits exactly
  assert.equal(accepts(poll, r, 11 * 60 + 30, REF), false); // 11:30–13:30 spills past 13:00
  assert.equal(accepts(poll, r, 6 * 60, REF), false); // 06:00–08:00 starts before 08:00
});

test("cross-timezone: availability is compared in absolute time", () => {
  // Singapore is UTC+8; Paris summer UTC+2 → SGT is 6h ahead.
  // Available 14:00–20:00 SGT = 08:00–14:00 Paris → a 09:00 Paris class fits.
  const r: PollResponse = { currentOk: false, availStart: "14:00", availEnd: "20:00", availTz: "Asia/Singapore" };
  assert.equal(accepts(poll, r, 9 * 60, REF), true); // 09:00 Paris = 15:00 SGT, within 14–20
  // Available 09:00–11:00 SGT = 03:00–05:00 Paris → no daytime Paris class fits.
  const r2: PollResponse = { currentOk: false, availStart: "09:00", availEnd: "11:00", availTz: "Asia/Singapore" };
  assert.equal(accepts(poll, r2, 9 * 60, REF), false);
});

test("aggregate ranks windows and recommends the most-accepted", () => {
  const responses: PollResponse[] = [
    { currentOk: true, availStart: null, availEnd: null, availTz: null }, // current only
    { currentOk: false, availStart: "10:00", availEnd: "12:00", availTz: "Europe/Paris" }, // only 10:00
    { currentOk: false, availStart: "10:00", availEnd: "13:00", availTz: "Europe/Paris" }, // 10:00 or 11:00
  ];
  const s = aggregate(poll, responses, REF);
  assert.equal(s.total, 3);
  assert.equal(s.currentOkCount, 1);
  const at10 = s.candidates.find((c) => c.startMin === 10 * 60)!;
  const at9 = s.candidates.find((c) => c.startMin === 9 * 60)!;
  assert.equal(at10.accepts, 2);
  assert.equal(at9.accepts, 1); // only the currentOk respondent
  assert.equal(s.recommended?.startMin, 10 * 60);
});

test("aggregate tie prefers the current window", () => {
  const responses: PollResponse[] = [
    { currentOk: true, availStart: null, availEnd: null, availTz: null },
    { currentOk: false, availStart: "10:00", availEnd: "12:00", availTz: "Europe/Paris" },
  ];
  // current (09:00) has 1, 10:00 has 1 → tie → recommend current.
  const s = aggregate(poll, responses, REF);
  assert.equal(s.recommended?.isCurrent, true);
});
