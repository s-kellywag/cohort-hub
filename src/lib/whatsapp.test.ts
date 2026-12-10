import assert from "node:assert/strict";
import { test } from "node:test";
import { isValidWhatsapp, whatsappLink } from "./whatsapp.ts";

test("isValidWhatsapp accepts 7-15 digit numbers, ignoring formatting", () => {
  assert.equal(isValidWhatsapp("+1 555 0100"), true);
  assert.equal(isValidWhatsapp("1234567"), true); // 7 digits, lower bound
  assert.equal(isValidWhatsapp("123456789012345"), true); // 15 digits, upper bound
});

test("isValidWhatsapp rejects too-short / too-long / digit-free input", () => {
  assert.equal(isValidWhatsapp("123456"), false); // 6 digits
  assert.equal(isValidWhatsapp("1234567890123456"), false); // 16 digits
  assert.equal(isValidWhatsapp("not a phone"), false);
  assert.equal(isValidWhatsapp(""), false);
});

test("whatsappLink builds a wa.me link from digits only", () => {
  assert.equal(whatsappLink("+1 555 0100"), "https://wa.me/15550100");
});

test("whatsappLink strips non-digits so nothing can be injected", () => {
  assert.equal(whatsappLink("15550100/../evil"), "https://wa.me/15550100");
});

test("whatsappLink returns null for null, empty, or out-of-range", () => {
  assert.equal(whatsappLink(null), null);
  assert.equal(whatsappLink(undefined), null);
  assert.equal(whatsappLink(""), null);
  assert.equal(whatsappLink("123456"), null); // 6 digits
  assert.equal(whatsappLink("1234567890123456"), null); // 16 digits
});
