import assert from "node:assert/strict";
import { test } from "node:test";
import { parseHeadcountCap } from "./headcount.ts";

test("blank, undefined, or null → null (no cap)", () => {
  assert.equal(parseHeadcountCap(undefined), null);
  assert.equal(parseHeadcountCap(null), null);
  assert.equal(parseHeadcountCap(""), null);
});

test("zero and negatives → null", () => {
  assert.equal(parseHeadcountCap("0"), null);
  assert.equal(parseHeadcountCap("-5"), null);
});

test("non-numeric → null", () => {
  assert.equal(parseHeadcountCap("lots"), null);
});

test("positive integers pass through", () => {
  assert.equal(parseHeadcountCap("12"), 12);
  assert.equal(parseHeadcountCap("1"), 1);
});

test("leading-number strings parse their integer prefix", () => {
  assert.equal(parseHeadcountCap("12 people"), 12);
});
