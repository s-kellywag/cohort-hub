import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidTimeZone, parseSchedulingProfile } from "./scheduling-profile.ts";

const blank = { timezone: "", home_city: "", work_start: "", work_end: "" };

test("isValidTimeZone accepts IANA names and rejects junk", () => {
  assert.equal(isValidTimeZone("Europe/Paris"), true);
  assert.equal(isValidTimeZone("Asia/Singapore"), true);
  assert.equal(isValidTimeZone("UTC"), true);
  assert.equal(isValidTimeZone("Mars/Olympus"), false);
  assert.equal(isValidTimeZone(""), false);
});

test("all-blank input clears every field", () => {
  const r = parseSchedulingProfile(blank);
  assert.ok(r.ok);
  assert.deepEqual(r.value, { timezone: null, home_city: null, work_start: null, work_end: null });
});

test("valid timezone + home city pass through", () => {
  const r = parseSchedulingProfile({ ...blank, timezone: "Europe/Paris", home_city: "  Lakeside  " });
  assert.ok(r.ok);
  assert.equal(r.value.timezone, "Europe/Paris");
  assert.equal(r.value.home_city, "Lakeside");
});

test("invalid timezone is rejected", () => {
  const r = parseSchedulingProfile({ ...blank, timezone: "Nowhere/Land" });
  assert.equal(r.ok, false);
});

test("valid working hours parse to integers", () => {
  const r = parseSchedulingProfile({ ...blank, work_start: "9", work_end: "18" });
  assert.ok(r.ok);
  assert.equal(r.value.work_start, 9);
  assert.equal(r.value.work_end, 18);
});

test("only one working-hours bound set is rejected", () => {
  const r = parseSchedulingProfile({ ...blank, work_start: "9", work_end: "" });
  assert.equal(r.ok, false);
});

test("start must be before end", () => {
  assert.equal(parseSchedulingProfile({ ...blank, work_start: "18", work_end: "9" }).ok, false);
  assert.equal(parseSchedulingProfile({ ...blank, work_start: "9", work_end: "9" }).ok, false);
});

test("out-of-range or non-numeric hours are rejected", () => {
  assert.equal(parseSchedulingProfile({ ...blank, work_start: "0", work_end: "25" }).ok, false);
  assert.equal(parseSchedulingProfile({ ...blank, work_start: "nine", work_end: "18" }).ok, false);
});
