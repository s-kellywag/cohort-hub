import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesSectionFilter, sectionsToCopy, yearSection, type SectionRow } from "./sections.ts";

const rows: SectionRow[] = [
  { member_id: "a", subject_id: "fin", section: "F1" },
  { member_id: "a", subject_id: "mac", section: "F1" },
  { member_id: "b", subject_id: "fin", section: "F2" },
  { member_id: "b", subject_id: "mac", section: "F1" },
  { member_id: "c", subject_id: "fin", section: "F2" },
];

test("yearSection: one section, mixed, or unset", () => {
  assert.equal(yearSection(rows, "a", ["fin", "mac"]), "F1");
  assert.equal(yearSection(rows, "b", ["fin", "mac"]), "mixed");
  assert.equal(yearSection(rows, "c", ["fin", "mac"]), "F2");
  assert.equal(yearSection(rows, "d", ["fin", "mac"]), null);
  assert.equal(yearSection(rows, "b", ["mac"]), "F1", "only the subjects asked about count");
});

test("sectionsToCopy carries each member's usual section onto a newly enabled subject", () => {
  const out = sectionsToCopy(rows, "ba");
  assert.deepEqual(
    out.sort((x, y) => x.member_id.localeCompare(y.member_id)),
    [
      { member_id: "a", subject_id: "ba", section: "F1" },
      { member_id: "b", subject_id: "ba", section: "F1" },
      { member_id: "c", subject_id: "ba", section: "F2" },
    ],
  );
  assert.deepEqual(sectionsToCopy(rows, "fin").map((r) => r.member_id), [], "never overwrites existing rows");
});

test("matchesSectionFilter", () => {
  assert.ok(matchesSectionFilter("F1", "all"));
  assert.ok(matchesSectionFilter(null, "unset"));
  assert.ok(!matchesSectionFilter("F1", "F2"));
  assert.ok(matchesSectionFilter("mixed", "mixed"));
});
