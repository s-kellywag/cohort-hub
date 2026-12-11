import assert from "node:assert/strict";
import { test } from "node:test";
import {
  selectAllowlistRows,
  selectSignedInMembers,
  type AllowlistViewRow,
} from "./allowlist-view.ts";

// --- fixtures --------------------------------------------------------------

const rows: AllowlistViewRow[] = [
  { email: "zoe@cohort.example", role: "member", status: "active", created_at: "2026-03-01T00:00:00Z" },
  { email: "amy@cohort.example", role: "admin", status: "revoked", created_at: "2026-01-15T00:00:00Z" },
  { email: "bob@cohort.example", role: "member", status: "active", created_at: "2026-02-10T00:00:00Z" },
];

// --- allowlist filter ------------------------------------------------------

test("search matches email substring (case-insensitive)", () => {
  const out = selectAllowlistRows(rows, { query: "AMY", sortKey: "email", sortDir: "asc" });
  assert.deepEqual(out.map((r) => r.email), ["amy@cohort.example"]);
});

test("search matches role", () => {
  const out = selectAllowlistRows(rows, { query: "admin", sortKey: "email", sortDir: "asc" });
  assert.deepEqual(out.map((r) => r.email), ["amy@cohort.example"]);
});

test("search matches status", () => {
  const out = selectAllowlistRows(rows, { query: "revoked", sortKey: "email", sortDir: "asc" });
  assert.deepEqual(out.map((r) => r.email), ["amy@cohort.example"]);
});

test("blank query returns all rows", () => {
  const out = selectAllowlistRows(rows, { query: "   ", sortKey: "email", sortDir: "asc" });
  assert.equal(out.length, 3);
});

test("no match returns empty", () => {
  const out = selectAllowlistRows(rows, { query: "nobody", sortKey: "email", sortDir: "asc" });
  assert.equal(out.length, 0);
});

// --- allowlist sort --------------------------------------------------------

test("sort by email ascending / descending", () => {
  const asc = selectAllowlistRows(rows, { query: "", sortKey: "email", sortDir: "asc" });
  assert.deepEqual(asc.map((r) => r.email), [
    "amy@cohort.example",
    "bob@cohort.example",
    "zoe@cohort.example",
  ]);
  const desc = selectAllowlistRows(rows, { query: "", sortKey: "email", sortDir: "desc" });
  assert.deepEqual(desc.map((r) => r.email), [
    "zoe@cohort.example",
    "bob@cohort.example",
    "amy@cohort.example",
  ]);
});

test("sort by created_at orders chronologically", () => {
  const asc = selectAllowlistRows(rows, { query: "", sortKey: "created_at", sortDir: "asc" });
  assert.deepEqual(asc.map((r) => r.email), [
    "amy@cohort.example",
    "bob@cohort.example",
    "zoe@cohort.example",
  ]);
});

test("does not mutate the input array", () => {
  const input = [...rows];
  selectAllowlistRows(input, { query: "", sortKey: "email", sortDir: "desc" });
  assert.deepEqual(input, rows);
});

// --- signed-in member filter ----------------------------------------------

test("only members with a non-null last sign-in are kept", () => {
  const members = [
    { id: "1", email: "in@cohort.example", name: null, role: "member" as const, created_at: "x", archived_at: null, lastSignInAt: "2026-04-01T00:00:00Z" },
    { id: "2", email: "invited@cohort.example", name: null, role: "member" as const, created_at: "x", archived_at: null, lastSignInAt: null },
  ];
  const out = selectSignedInMembers(members);
  assert.deepEqual(out.map((m) => m.email), ["in@cohort.example"]);
});

test("scales: 200-member cohort filters correctly", () => {
  // Larger cohorts (the hub may be adopted by 100-200 person cohorts) — half
  // invited-not-signed-in, half active.
  const members = Array.from({ length: 200 }, (_, i) => ({
    id: String(i),
    email: `p${i}@cohort.example`,
    name: null,
    role: "member" as const,
    created_at: "x",
    archived_at: null,
    lastSignInAt: i % 2 === 0 ? "2026-04-01T00:00:00Z" : null,
  }));
  assert.equal(selectSignedInMembers(members).length, 100);
});

test("filters by cohort and searches the cohort name", () => {
  const rows = [
    { email: "a@cohort.example", role: "member", status: "active", created_at: "2026-01-01", cohort: "NORTH 27" },
    { email: "b@cohort.example", role: "member", status: "active", created_at: "2026-01-02", cohort: "SOUTH 27" },
  ] as Parameters<typeof selectAllowlistRows>[0];
  const base = { query: "", sortKey: "email" as const, sortDir: "asc" as const };
  assert.deepEqual(selectAllowlistRows(rows, { ...base, cohort: "SOUTH 27" }).map((r) => r.email), ["b@cohort.example"]);
  assert.deepEqual(selectAllowlistRows(rows, { ...base, query: "north" }).map((r) => r.email), ["a@cohort.example"]);
});
