import assert from "node:assert/strict";
import { test } from "node:test";
import { outlookDisplayName, outlookEntry, outlookList } from "./outlook.ts";

test("formats SURNAME Given from a display name", () => {
  assert.equal(outlookDisplayName("Pat Example", "x@cohort.example"), "EXAMPLE Pat");
});

test("handles multi-word given names (surname = last token)", () => {
  assert.equal(outlookDisplayName("Ada Grace Lovelace", "x@cohort.example"), "LOVELACE Ada Grace");
});

test("keeps hyphens intact in both given name and surname", () => {
  assert.equal(outlookDisplayName("Jean-Luc Picard-Riker", "x@cohort.example"), "PICARD-RIKER Jean-Luc");
});

test("falls back to firstname.lastname email when no name", () => {
  assert.equal(outlookDisplayName(null, "pat.example@cohort.example"), "EXAMPLE Pat");
  assert.equal(outlookDisplayName("  ", "sam.sample@cohort.example"), "SAMPLE Sam");
});

test("title-cases each hyphen segment of an email local-part", () => {
  assert.equal(outlookDisplayName(null, "jean-luc.picard@cohort.example"), "PICARD Jean-Luc");
});

test("falls back to the local-part when the email isn't first.last", () => {
  assert.equal(outlookDisplayName(null, "spock@cohort.example"), "spock");
});

test("outlookEntry wraps the name in quotes with <email>", () => {
  assert.equal(
    outlookEntry("Pat Example", "pat.example@cohort.example"),
    '"EXAMPLE Pat" <pat.example@cohort.example>',
  );
});

test("outlookList joins entries with semicolons", () => {
  const list = outlookList([
    { name: "Pat Example", email: "pat.example@cohort.example" },
    { name: null, email: "sam.sample@cohort.example" },
  ]);
  assert.equal(
    list,
    '"EXAMPLE Pat" <pat.example@cohort.example>; "SAMPLE Sam" <sam.sample@cohort.example>',
  );
});
