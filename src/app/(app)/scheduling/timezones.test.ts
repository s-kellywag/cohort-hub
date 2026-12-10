process.env.TZ = "UTC"; // buildDayColumns anchors to a tz arg, but keep host TZ fixed

import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildDayColumns,
  hourLabel,
  isAvailableHour,
  localHour,
  tzOffsetMinutes,
} from "./timezones.ts";

// A winter instant avoids DST ambiguity, so offsets are stable.
const WINTER = new Date("2026-01-15T12:00:00Z");

test("tzOffsetMinutes returns DST-correct offsets", () => {
  assert.equal(tzOffsetMinutes("UTC", WINTER), 0);
  assert.equal(tzOffsetMinutes("Europe/Paris", WINTER), 60); // CET
  assert.equal(tzOffsetMinutes("Asia/Singapore", WINTER), 480);
  assert.equal(tzOffsetMinutes("America/New_York", WINTER), -300); // EST
});

test("tzOffsetMinutes reflects summer DST", () => {
  const summer = new Date("2026-07-15T12:00:00Z");
  assert.equal(tzOffsetMinutes("Europe/Paris", summer), 120); // CEST
  assert.equal(tzOffsetMinutes("America/New_York", summer), -240); // EDT
});

test("localHour maps an instant into each timezone", () => {
  assert.equal(localHour("UTC", WINTER), 12);
  assert.equal(localHour("Europe/Paris", WINTER), 13);
  assert.equal(localHour("Asia/Singapore", WINTER), 20);
  assert.equal(localHour("America/New_York", WINTER), 7);
});

test("buildDayColumns yields 24 hourly instants anchored to local midnight", () => {
  const cols = buildDayColumns("Asia/Singapore", WINTER);
  assert.equal(cols.length, 24);
  // First column is local midnight in Singapore.
  assert.equal(localHour("Asia/Singapore", cols[0]), 0);
  assert.equal(localHour("Asia/Singapore", cols[9]), 9);
  // Columns are exactly one hour apart.
  assert.equal(cols[1].getTime() - cols[0].getTime(), 3600_000);
});

test("buildDayColumns dayOffset moves to the next day", () => {
  const today = buildDayColumns("Europe/Paris", WINTER, 0);
  const tomorrow = buildDayColumns("Europe/Paris", WINTER, 1);
  assert.equal(tomorrow[0].getTime() - today[0].getTime(), 24 * 3600_000);
});

test("isAvailableHour uses explicit hours or an 8–22 default", () => {
  assert.equal(isAvailableHour(9, 9, 18), true);
  assert.equal(isAvailableHour(18, 9, 18), false); // end is exclusive
  assert.equal(isAvailableHour(7, 9, 18), false);
  // Defaults when unset:
  assert.equal(isAvailableHour(8, null, null), true);
  assert.equal(isAvailableHour(22, null, null), false);
  assert.equal(isAvailableHour(2, null, null), false);
});

test("hourLabel formats 12-hour clock with am/pm", () => {
  assert.equal(hourLabel(0), "12am");
  assert.equal(hourLabel(9), "9am");
  assert.equal(hourLabel(12), "12pm");
  assert.equal(hourLabel(23), "11pm");
});
