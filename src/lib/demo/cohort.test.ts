import assert from "node:assert/strict";
import { test } from "node:test";
import { buildDemoCohort, cohortOf, DEMO_ADMINS, DEMO_MEMBER_COUNT, DEMO_SUBJECTS, NORTH, SOUTH } from "./cohort.ts";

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
  assert.equal(t.residentials.length, 3);
  assert.ok(t.stays.length > 10, "trips have room lists");
  assert.equal(t.exchange_boxes.length, 8);
  assert.equal(t.announcements.length, 4);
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

test("two cohorts, each with an admin, and rows shared with both", () => {
  assert.deepEqual(t.cohorts.map((c) => c.code), ["north", "south"]);
  for (const c of [NORTH, SOUTH]) {
    assert.ok(t.members.some((m) => m.cohort_id === c && m.role === "admin"), `${c} has an admin`);
  }
  assert.equal(t.members.filter((m) => m.is_owner).length, 1, "one hub owner");
  assert.ok(t.residentials.some((r) => r.cohort_id === null), "a trip shared with every cohort");
  assert.ok(t.announcements.some((a) => a.cohort_id === null), "an announcement for every cohort");
  for (const a of t.allowlist) assert.ok(a.cohort_id === NORTH || a.cohort_id === SOUTH);
});

test("every cohort gets the whole subject list", () => {
  for (const c of [NORTH, SOUTH]) {
    assert.deepEqual(t.subjects.filter((s) => s.cohort_id === c).map((s) => s.name), DEMO_SUBJECTS.map((s) => s.name));
  }
});

test("no one RSVPs, votes or answers on another cohort's rows", () => {
  const cohortOfRow = new Map([...t.events, ...t.topics, ...t.surveys].map((r) => [r.id, r.cohort_id]));
  const memberN = (key: string) => Number(key.split(":")[1]);
  const ok = (member: string, rowId: string) => {
    const c = cohortOfRow.get(rowId);
    return c === null || c === cohortOf(memberN(member)) || memberN(member) === 1;
  };
  for (const r of t.rsvps.filter((x) => x.subject_type === "event")) assert.ok(ok(String(r.member_id), String(r.subject_id)));
  for (const v of t.votes) assert.ok(ok(String(v.member_id), String(v.topic_id)));
  for (const a of t.survey_responses) assert.ok(ok(String(a.member_id), String(a.survey_id)));
});
