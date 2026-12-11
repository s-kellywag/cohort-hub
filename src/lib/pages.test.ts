import assert from "node:assert/strict";
import { test } from "node:test";
import {
  APP_PAGES,
  adminPageRows,
  archiveKey,
  isArchived,
  isPageListed,
  isPageVisible,
  selectAdminPages,
  toggleablePages,
  type PageFlags,
} from "./pages.ts";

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

test("an admin-archived page is closed to members, leaves every menu, and keeps its show/hide setting", () => {
  const flags: PageFlags = { "/surveys": true, [archiveKey("/surveys")]: true };
  assert.equal(isArchived("/surveys", flags), true);
  assert.equal(isPageVisible("/surveys", false, flags), false);
  assert.equal(isPageVisible("/surveys", true, flags), true, "admins can still open it by link");
  assert.equal(isPageListed("/surveys", true, flags), false, "out of the admin menu too");
  const restored = { ...flags, [archiveKey("/surveys")]: false };
  assert.equal(isPageVisible("/surveys", false, restored), true);
  assert.equal(isArchived("/profile", { [archiveKey("/profile")]: true }), false, "core pages can't be archived");
});

test("admin page rows: statuses, filters and sorts", () => {
  const flags: PageFlags = { "/topics": false, [archiveKey("/surveys")]: true };
  const rows = adminPageRows(flags);
  const status = (h: string) => rows.find((r) => r.href === h)?.status;
  assert.equal(status("/calendar"), "visible");
  assert.equal(status("/topics"), "admins");
  assert.equal(status("/surveys"), "archived");
  assert.ok(!rows.some((r) => r.href === "/profile"));

  const active = selectAdminPages(rows, { query: "", filter: "active", sort: "menu" });
  assert.ok(!active.some((r) => r.status === "archived"));
  assert.deepEqual(
    selectAdminPages(rows, { query: "", filter: "archived", sort: "menu" }).map((r) => r.href),
    ["/surveys"],
  );
  assert.deepEqual(
    selectAdminPages(rows, { query: "EXPERT", filter: "active", sort: "menu" }).map((r) => r.href),
    ["/expertise-exchange"],
  );
  const az = selectAdminPages(rows, { query: "", filter: "active", sort: "az" }).map((r) => r.label);
  assert.deepEqual(az, [...az].sort((a, b) => a.localeCompare(b)));
  const byStatus = selectAdminPages(rows, { query: "", filter: "active", sort: "status" });
  assert.equal(byStatus.at(-1)?.status, "admins");
});
