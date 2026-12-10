import assert from "node:assert/strict";
import { test } from "node:test";
import { APP_PAGES, isPageVisible, toggleablePages, type PageFlags } from "./pages.ts";

test("admins see every page regardless of flags", () => {
  const flags: PageFlags = { "/calendar": false, "/topics": false };
  for (const p of APP_PAGES) {
    assert.equal(isPageVisible(p.href, true, flags), true);
  }
});

test("core (non-toggleable) pages are always visible to members", () => {
  assert.equal(isPageVisible("/profile", false, { "/profile": false }), true);
  assert.equal(isPageVisible("/dashboard", false, {}), true);
  assert.equal(isPageVisible("/notifications", false, {}), true);
});

test("toggleable pages default to visible when no flag is set", () => {
  assert.equal(isPageVisible("/calendar", false, {}), true);
  assert.equal(isPageVisible("/scheduling", false, {}), true);
});

test("a disabled flag hides a toggleable page from members", () => {
  assert.equal(isPageVisible("/scheduling", false, { "/scheduling": false }), false);
  assert.equal(isPageVisible("/topics", false, { "/topics": true }), true);
});

test("unknown pages are visible (not managed by flags)", () => {
  assert.equal(isPageVisible("/something-new", false, {}), true);
});

test("toggleablePages excludes the core pages", () => {
  const hrefs = toggleablePages().map((p) => p.href);
  assert.ok(!hrefs.includes("/profile"));
  assert.ok(!hrefs.includes("/dashboard"));
  assert.ok(hrefs.includes("/calendar"));
});
