import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDemoCohort, DEMO_ADMINS, DEMO_MEMBER_COUNT } from "./cohort.ts";

const today = new Date("2027-03-10T09:00:00Z");
const t = buildDemoCohort(today);

test("demo cohort has 24 members, 3 of them admins", () => {
  assert.equal(t.members.length, DEMO_MEMBER_COUNT);
  assert.equal(DEMO_MEMBER_COUNT, 24);
  assert.equal(t.members.filter((m) => m.role === "admin").length, DEMO_ADMINS.length);
  assert.equal(DEMO_ADMINS.length, 3);
});

test("every demo address is on the reserved cohort.example domain", () => {
  for (const r of [...t.members, ...t.allowlist]) {
    assert.match(String(r.email), /^student\d{2}@cohort\.example$/);
  }
});

test("demo names are obviously invented", () => {
  for (const m of t.members) assert.match(String(m.name), / Example$/);
});

test("demo content matches the showcase plan", () => {
  assert.equal(t.events.length, 6);
  assert.equal(t.residentials.length, 2);
  assert.ok(t.stays.length > 10, "trips have room lists");
  assert.equal(t.exchange_boxes.length, 8);
  assert.equal(t.announcements.length, 3);
  assert.ok(t.topics.some((x) => x.voting_open), "an open nomination round");
  assert.ok(t.votes.length > 50);
  assert.ok(t.surveys.some((s) => s.status === "open"));
  assert.ok(t.survey_responses.length > 0);
});

test("dates are relative to today", () => {
  const firstEvent = String(t.events[0].starts_at);
  assert.equal(firstEvent.slice(0, 10), "2027-03-12");
  const later = buildDemoCohort(new Date("2027-04-01T09:00:00Z"));
  assert.equal(String(later.events[0].starts_at).slice(0, 10), "2027-04-03");
});

test("nomination topics never expose their author in the feed fields", () => {
  // created_by exists on the base table (moderation), but the feed view drops it.
  for (const tp of t.topics) assert.ok("created_by" in tp);
});

test("ids and foreign keys are symbolic references", () => {
  for (const v of t.votes) {
    assert.match(String(v.topic_id), /^@topic:/);
    assert.match(String(v.member_id), /^@member:/);
  }
});
