import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALLOWED_EMAIL_DOMAIN,
  DEFAULT_EMAIL_DOMAIN,
  isAllowedDomainEmail,
  parseAllowedDomain,
} from "./email-domain.ts";

// Test data uses reserved domains (RFC 2606/6761), injected explicitly.
const D = "cohort.example";

test("default domain is the reserved cohort.example", () => {
  assert.equal(DEFAULT_EMAIL_DOMAIN, "cohort.example");
  assert.equal(parseAllowedDomain(undefined), "cohort.example");
  assert.equal(parseAllowedDomain(""), "cohort.example");
  assert.equal(parseAllowedDomain("   "), "cohort.example");
});

test("ALLOWED_EMAIL_DOMAIN follows the env var (or the default)", () => {
  const expected = parseAllowedDomain(process.env.ALLOWED_EMAIL_DOMAIN);
  assert.equal(ALLOWED_EMAIL_DOMAIN, expected);
});

test("parseAllowedDomain accepts bare domains and normalizes case", () => {
  assert.equal(parseAllowedDomain("School.Example"), "school.example");
  assert.equal(parseAllowedDomain(" alumni.school.test "), "alumni.school.test");
  assert.equal(parseAllowedDomain("my-club.example.org"), "my-club.example.org");
});

test("parseAllowedDomain rejects anything that is not a bare domain", () => {
  for (const bad of [
    "@cohort.example",
    "student@cohort.example",
    "https://cohort.example",
    "cohort.example/path",
    "cohort",
    "-cohort.example",
    "cohort-.example",
    "coh ort.example",
    "cohort..example",
  ]) {
    assert.throws(() => parseAllowedDomain(bad), /bare domain/, bad);
  }
});

test("accepts addresses at the configured domain", () => {
  assert.ok(isAllowedDomainEmail("student01@cohort.example", D));
  assert.ok(isAllowedDomainEmail("first.last@cohort.example", D));
});

test("refuses sign-in from other domains and look-alikes", () => {
  assert.ok(!isAllowedDomainEmail("student01@other.example", D));
  assert.ok(!isAllowedDomainEmail("student01@evilcohort.example", D));
  assert.ok(!isAllowedDomainEmail("student01@sub.cohort.example", D));
  assert.ok(!isAllowedDomainEmail("student01@cohort.example.attacker.test", D));
  assert.ok(!isAllowedDomainEmail("cohort.example", D));
  assert.ok(!isAllowedDomainEmail("", D));
});

test("defaults to the configured domain when none is injected", () => {
  assert.ok(isAllowedDomainEmail(`student01@${ALLOWED_EMAIL_DOMAIN}`));
  assert.ok(!isAllowedDomainEmail("student01@another-school.test"));
});
