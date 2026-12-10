import assert from "node:assert/strict";
import { test } from "node:test";
import { emailSchemaFor } from "./schema.ts";

const schema = emailSchemaFor("cohort.example");

test("login accepts an address at the allowed domain (case-insensitive)", () => {
  const r = schema.safeParse({ email: "Student01@Cohort.Example" });
  assert.ok(r.success);
  assert.equal(r.data.email, "student01@cohort.example");
});

test("login refuses a sign-in from another domain before any code is sent", () => {
  for (const email of [
    "student01@other.example",
    "student01@cohort.example.attacker.test",
    "student01@sub.cohort.example",
  ]) {
    const r = schema.safeParse({ email });
    assert.equal(r.success, false, email);
    assert.match(r.error!.issues[0].message, /@cohort\.example/);
  }
});

test("login refuses malformed input", () => {
  assert.equal(schema.safeParse({ email: "not-an-email" }).success, false);
  assert.equal(schema.safeParse({ email: "" }).success, false);
});
