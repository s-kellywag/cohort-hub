// Proves the demo seed against the migration chain without a database:
// every table and column the seed writes must be created by a migration,
// and no migration may reference the course-content modules this edition
// removed. (With the Supabase CLI installed, `supabase db reset` is the full
// check; see docs/TESTING.md.)
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { buildDemoCohort } from "./cohort.ts";
import { buildSeedSql, SEED_ORDER } from "./seed-sql.ts";

const MIGRATIONS = join(import.meta.dirname, "..", "..", "..", "supabase", "migrations");
const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort();
const sql = files.map((f) => readFileSync(join(MIGRATIONS, f), "utf8")).join("\n");
const noComments = sql.replace(/--[^\n]*/g, "");

function schema(): Map<string, Set<string>> {
  const tables = new Map<string, Set<string>>();
  for (const m of noComments.matchAll(/create table if not exists public\.(\w+)\s*\(([\s\S]*?)\n\);/g)) {
    const cols = new Set<string>();
    for (const line of m[2].split("\n")) {
      const w = line.trim().split(/\s+/)[0];
      if (w && !/^(unique|primary|check|constraint|foreign|\))/i.test(w)) cols.add(w.replace(/,$/, ""));
    }
    tables.set(m[1], cols);
  }
  for (const m of noComments.matchAll(/alter table (?:if exists )?public\.(\w+)\s+add column if not exists (\w+)/g)) {
    tables.get(m[1])?.add(m[2]);
  }
  // Columns added to several tables in a loop: foreach t in array array['a', 'b'] loop ... end loop.
  for (const m of noComments.matchAll(/foreach t in array array\[([^\]]+)\][\s\S]*?loop([\s\S]*?)end loop/g)) {
    const names = [...m[1].matchAll(/'(\w+)'/g)].map((x) => x[1]);
    for (const col of m[2].matchAll(/add column if not exists (\w+)/g)) {
      for (const n of names) tables.get(n)?.add(col[1]);
    }
  }
  for (const m of noComments.matchAll(/alter table (?:if exists )?public\.(\w+) rename column (\w+) to (\w+)/g)) {
    const t = tables.get(m[1]);
    if (t?.delete(m[2])) t.add(m[3]);
  }
  for (const m of noComments.matchAll(/alter table (?:if exists )?public\.(\w+)\s+drop column if exists (\w+)/g)) {
    tables.get(m[1])?.delete(m[2]);
  }
  return tables;
}

test("migrations are ordered and contain no course-content modules", () => {
  assert.ok(files.length >= 20);
  assert.deepEqual([...files].sort(), files);
  assert.doesNotMatch(sql, /trainer|study_card|study_tools|term_ahead/i);
});

test("every seeded table and column exists in the migration chain", () => {
  const tables = schema();
  const demo = buildDemoCohort(new Date("2027-03-10T00:00:00Z"));
  const missing: string[] = [];
  for (const table of SEED_ORDER) {
    const cols = tables.get(table);
    if (!cols) { missing.push(`table ${table}`); continue; }
    for (const row of demo[table] ?? []) {
      for (const c of Object.keys(row)) {
        if (table === "members" && c === "last_sign_in_at") continue; // goes to auth.users
        if (!cols.has(c)) missing.push(`${table}.${c}`);
      }
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

test("the seed covers every table the demo cohort defines", () => {
  const demo = buildDemoCohort();
  const views = new Set(["cycles", "exchange_votes", "exchange_polls", "exchange_session_log", "exchange_box_meta", "timeslot_responses"]);
  for (const [table, rows] of Object.entries(demo)) {
    if (rows.length === 0 && views.has(table)) continue;
    assert.ok(SEED_ORDER.includes(table), `${table} is not in SEED_ORDER`);
  }
});

test("seed SQL is one transaction, uses stable md5 ids and reserved addresses only", () => {
  const out = buildSeedSql(new Date("2027-03-10T00:00:00Z"));
  assert.match(out, /^begin;$/m);
  assert.match(out, /^commit;$/m);
  assert.match(out, /md5\('cohort-hub:member:01'\)::uuid/);
  for (const m of out.matchAll(/'([^'\s]+@[^'\s]+)'/g)) assert.match(m[1], /@cohort\.example$/);
  assert.doesNotMatch(out, /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i, "no literal UUIDs");
});
