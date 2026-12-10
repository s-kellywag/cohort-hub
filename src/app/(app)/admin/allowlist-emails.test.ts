import assert from "node:assert/strict";
import { test } from "node:test";
import { ALLOWED_EMAIL_DOMAIN } from "../../../lib/email-domain.ts";
import { parseEmails, safeHttp } from "./allowlist-emails.ts";

// Test data uses a reserved domain (RFC 2606), injected in place of the real one.
const D = "cohort.example";

test("splits on space, comma, semicolon and newline", () => {
  const { valid } = parseEmails("a@cohort.example, b@cohort.example; c@cohort.example\nd@cohort.example e@cohort.example", D);
  assert.deepEqual(valid, [
    "a@cohort.example",
    "b@cohort.example",
    "c@cohort.example",
    "d@cohort.example",
    "e@cohort.example",
  ]);
});

test("lowercases and dedupes", () => {
  const { valid } = parseEmails("Amy@COHORT.example, amy@cohort.example", D);
  assert.deepEqual(valid, ["amy@cohort.example"]);
});

test("separates other-domain and malformed addresses as invalid", () => {
  const { valid, invalid } = parseEmails("ok@cohort.example bob@other.example notanemail", D);
  assert.deepEqual(valid, ["ok@cohort.example"]);
  assert.deepEqual(invalid, ["bob@other.example", "notanemail"]);
});

test("empty input yields empty lists", () => {
  assert.deepEqual(parseEmails("   \n  ", D), { valid: [], invalid: [] });
});

test("safeHttp keeps http(s) and empty, drops everything else", () => {
  assert.equal(safeHttp("https://lms.example"), "https://lms.example");
  assert.equal(safeHttp("http://x.test"), "http://x.test");
  assert.equal(safeHttp(""), "");
  assert.equal(safeHttp("javascript:alert(1)"), "");
  assert.equal(safeHttp("data:text/html,<script>"), "");
  assert.equal(safeHttp("ftp://x.test"), "");
});

test("defaults to the production domain when none is injected", () => {
  const { valid, invalid } = parseEmails(`student1@${ALLOWED_EMAIL_DOMAIN} student2@another-school.test`);
  assert.deepEqual(valid, [`student1@${ALLOWED_EMAIL_DOMAIN}`]);
  assert.deepEqual(invalid, ["student2@another-school.test"]);
});
