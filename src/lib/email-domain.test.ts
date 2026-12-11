import assert from "node:assert/strict";
import { test } from "node:test";
import {
  ALLOWED_EMAIL_DOMAIN,
  ALLOWED_EMAIL_DOMAINS,
  domainsLabel,
  resolveTestEmailDomain,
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

test("staging adds a test domain outside production", () => {
  assert.equal(
    resolveTestEmailDomain({ VERCEL_ENV: "preview", STAGING_SIGNIN_EMAIL_DOMAIN: " Test.Example " }, D),
    "test.example",
  );
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: "test.example" }, D), "test.example");
});

test("production never adds a test domain", () => {
  assert.equal(
    resolveTestEmailDomain({ VERCEL_ENV: "production", STAGING_SIGNIN_EMAIL_DOMAIN: "test.example" }, D),
    null,
  );
});

test("missing, malformed or duplicate test domain is ignored", () => {
  assert.equal(resolveTestEmailDomain({}, D), null);
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: "" }, D), null);
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: "@test.example" }, D), null);
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: "localhost" }, D), null);
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: "a.example/x" }, D), null);
  assert.equal(resolveTestEmailDomain({ STAGING_SIGNIN_EMAIL_DOMAIN: D }, D), null);
});

test("a list of domains accepts any of them and nothing else", () => {
  const both = ["cohort.example", "test.example"];
  assert.ok(isAllowedDomainEmail("a@cohort.example", both));
  assert.ok(isAllowedDomainEmail("a+x@test.example", both));
  assert.ok(!isAllowedDomainEmail("a@other.example", both));
  assert.ok(!isAllowedDomainEmail("a@eviltest.example", both));
});

test("with no test-domain env var only the main domain is allowed", () => {
  if (!process.env.STAGING_SIGNIN_EMAIL_DOMAIN) assert.deepEqual(ALLOWED_EMAIL_DOMAINS, [ALLOWED_EMAIL_DOMAIN]);
  assert.equal(domainsLabel(["a.example", "b.example"]), "@a.example or @b.example");
});
