import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canRequestSwitch,
  oppositeSection,
  switchDeadlineMs,
  type EligibilityInput,
} from "./policy.ts";

test("oppositeSection flips F1/F2", () => {
  assert.equal(oppositeSection("F1"), "F2");
  assert.equal(oppositeSection("F2"), "F1");
});

test("switchDeadlineMs is 24h before the earlier session (DST-aware)", () => {
  // 2026-01-15 09:00 CET (UTC+1) = 08:00Z; minus 24h = 2026-01-14T08:00:00Z.
  const ms = switchDeadlineMs("2026-01-15", "09:00", "Europe/Paris");
  assert.equal(ms, Date.parse("2026-01-14T08:00:00Z"));
});

test("switchDeadlineMs reflects summer DST offset", () => {
  // 2026-07-15 09:00 CEST (UTC+2) = 07:00Z; minus 24h = 2026-07-14T07:00:00Z.
  const ms = switchDeadlineMs("2026-07-15", "09:00", "Europe/Paris");
  assert.equal(ms, Date.parse("2026-07-14T07:00:00Z"));
});

const base: EligibilityInput = {
  switchEnabled: true,
  nowMs: Date.parse("2026-01-10T00:00:00Z"),
  deadlineMs: Date.parse("2026-01-14T08:00:00Z"),
  allowanceLeft: 2,
  capacityLeft: 2,
};

test("eligible when open, before deadline, allowance + capacity left", () => {
  assert.deepEqual(canRequestSwitch(base), { ok: true });
});

test("blocked when switching disabled for the subject", () => {
  assert.equal(canRequestSwitch({ ...base, switchEnabled: false }).ok, false);
});

test("blocked after the deadline", () => {
  const r = canRequestSwitch({ ...base, nowMs: Date.parse("2026-01-14T08:00:01Z") });
  assert.equal(r.ok, false);
});

test("allowed exactly at the deadline", () => {
  const r = canRequestSwitch({ ...base, nowMs: base.deadlineMs });
  assert.equal(r.ok, true);
});

test("blocked when no allowance left", () => {
  assert.equal(canRequestSwitch({ ...base, allowanceLeft: 0 }).ok, false);
});

test("blocked when the target timeslot is full", () => {
  assert.equal(canRequestSwitch({ ...base, capacityLeft: 0 }).ok, false);
});
