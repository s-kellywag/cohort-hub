import assert from "node:assert/strict";
import { test } from "node:test";
import { audienceLabel, parseWhatsappScope, postCohort } from "./cohort-scope.ts";

// Test ids built from parts, so no UUID literal sits in the source.
const cohortId = (n: number) => ["c0000000", "0000", "4000", "8000", String(n).padStart(12, "0")].join("-");
const OWN = cohortId(1);
const SOUTH = cohortId(2);
const KNOWN = [OWN, SOUTH];

test("WhatsApp scope defaults to own cohort", () => {
  assert.deepEqual(parseWhatsappScope(undefined, [], OWN, KNOWN), { scope: "own", cohorts: [] });
  assert.deepEqual(parseWhatsappScope("weird", [SOUTH], OWN, KNOWN), { scope: "own", cohorts: [] });
});

test("'all' ignores any ticked cohorts", () => {
  assert.deepEqual(parseWhatsappScope("all", [SOUTH], OWN, KNOWN), { scope: "all", cohorts: [] });
});

test("'chosen' keeps only real, other cohorts, once each", () => {
  assert.deepEqual(parseWhatsappScope("chosen", [SOUTH, SOUTH, OWN, "nope", cohortId(9)], OWN, KNOWN), {
    scope: "chosen",
    cohorts: [SOUTH],
  });
});

test("'chosen' with nothing valid falls back to own", () => {
  assert.deepEqual(parseWhatsappScope("chosen", [OWN], OWN, KNOWN), { scope: "own", cohorts: [] });
});

test("only admins can post to the whole program", () => {
  assert.equal(postCohort("all", OWN, true), null);
  assert.equal(postCohort("all", OWN, false), OWN);
  assert.equal(postCohort("own", OWN, true), OWN);
  assert.equal(postCohort(undefined, OWN, true), OWN);
});

test("audience labels", () => {
  const cohorts = [{ id: SOUTH, code: "south", name: "Demo Cohort 2027 – South", badge: "SOUTH 27" }];
  assert.equal(audienceLabel(null, cohorts), "All cohorts");
  assert.equal(audienceLabel(SOUTH, cohorts), "SOUTH 27");
  assert.equal(audienceLabel(OWN, cohorts), "Cohort");
});
