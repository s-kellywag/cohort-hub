process.env.TZ = "UTC"; // currentWeekRange uses local time; pin TZ for determinism

import assert from "node:assert/strict";
import { test } from "node:test";
import { addDays, currentWeekRange } from "./dates.ts";

// --- addDays ---------------------------------------------------------------

test("addDays adds days within a month", () => {
  assert.equal(addDays("2026-07-01", 1), "2026-07-02");
  assert.equal(addDays("2026-07-10", 5), "2026-07-15");
});

test("addDays rolls over month and year boundaries", () => {
  assert.equal(addDays("2026-07-31", 1), "2026-08-01");
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
});

test("addDays handles leap day", () => {
  assert.equal(addDays("2028-02-28", 1), "2028-02-29"); // 2028 is a leap year
  assert.equal(addDays("2026-02-28", 1), "2026-03-01"); // 2026 is not
});

test("addDays supports negative offsets", () => {
  assert.equal(addDays("2026-08-01", -1), "2026-07-31");
});

// --- currentWeekRange (Monday–Sunday) --------------------------------------

test("returns Monday 00:00 to Sunday 23:59 for a midweek date", () => {
  // 2026-06-17 is a Wednesday.
  const { start, end } = currentWeekRange(new Date("2026-06-17T12:00:00"));
  assert.equal(start.getFullYear(), 2026);
  assert.equal(start.getMonth(), 5); // June
  assert.equal(start.getDate(), 15); // Monday
  assert.equal(start.getHours(), 0);
  assert.equal(end.getDate(), 21); // Sunday
  assert.equal(end.getHours(), 23);
  assert.equal(end.getMinutes(), 59);
});

test("treats Sunday as the end of the current week, not the start", () => {
  // 2026-06-21 is a Sunday → week is still Mon 15th .. Sun 21st.
  const { start, end } = currentWeekRange(new Date("2026-06-21T12:00:00"));
  assert.equal(start.getDate(), 15);
  assert.equal(end.getDate(), 21);
});

test("Monday maps to itself as the start", () => {
  const { start } = currentWeekRange(new Date("2026-06-15T08:00:00"));
  assert.equal(start.getDate(), 15);
});
