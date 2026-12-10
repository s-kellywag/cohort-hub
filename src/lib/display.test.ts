import assert from "node:assert/strict";
import { test } from "node:test";
import type { CohortMemberRow } from "@/lib/db/types";
import { displayName, nameMap } from "./display.ts";

test("prefers a trimmed name when present", () => {
  assert.equal(displayName({ name: "  Ada Lovelace  ", email: "ada@cohort.example" }), "Ada Lovelace");
});

test("falls back to the email local-part when name is blank", () => {
  assert.equal(displayName({ name: "   ", email: "grace@cohort.example" }), "grace");
  assert.equal(displayName({ name: null, email: "alan@cohort.example" }), "alan");
});

test("uses the separate email arg for a CohortMemberRow with no email field", () => {
  const row: CohortMemberRow = { id: "1", name: null, whatsapp: null };
  assert.equal(displayName(row, "katherine@cohort.example"), "katherine");
});

test("falls back to 'Someone' when neither name nor email is available", () => {
  const row: CohortMemberRow = { id: "1", name: null, whatsapp: null };
  assert.equal(displayName(row), "Someone");
});

test("nameMap maps each id to its display name", () => {
  const rows: CohortMemberRow[] = [
    { id: "a", name: "Ada", whatsapp: null },
    { id: "b", name: null, whatsapp: null },
  ];
  const m = nameMap(rows);
  assert.equal(m.get("a"), "Ada");
  assert.equal(m.get("b"), "Someone"); // no name, no email on the view row
  assert.equal(m.size, 2);
});
