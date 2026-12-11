// The demo seed against the real schema: applies every migration, then the
// seed SQL that `npm run demo:seed` writes (built fresh here, for today), to an
// in-memory Postgres, and checks the two demo cohorts landed. This is the
// `supabase db reset` path minus Docker. Run: npm run test:rls
import { boot, as, migrationFiles } from "./boot.mjs";
import { buildSeedSql } from "../../src/lib/demo/seed-sql.ts";

process.on("uncaughtException", (e) => { console.error("ERROR:", e.message); process.exit(1); });
process.on("unhandledRejection", (e) => { console.error("ERROR:", e?.message); process.exit(1); });

const db = await boot(migrationFiles());
try {
  await db.exec(buildSeedSql(new Date()));
} catch (e) {
  console.error("seed failed:", e.message);
  process.exit(1);
}
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log("FAIL:", msg); } };
const one = async (sql) => (await db.query(sql)).rows[0];

ok((await one("select count(*)::int n from public.cohorts")).n === 2, "two cohorts");
ok((await one("select count(*)::int n from public.cohorts where code = 'main'")).n === 0, "the migration's first cohort was renamed");
ok((await one("select count(*)::int n from public.members")).n === 24, "24 members");
ok((await one("select count(*)::int n from public.members m join public.cohorts c on c.id = m.cohort_id where c.code = 'south'")).n === 8, "8 South members");
ok((await one("select count(*)::int n from public.members where is_owner")).n === 1, "one hub owner");
ok((await one("select count(*)::int n from public.app_config where cohort_id is null")).n === 0, "settings all belong to a cohort");

// A South member sees South and shared rows only; the owner sees everything.
const id = async (email) => (await one(`select id from public.members where email = '${email}'`)).id;
const south = await id("student20@cohort.example");
const owner = await id("student01@cohort.example");
const northOnly = (await one("select count(*)::int n from public.events e join public.cohorts c on c.id = e.cohort_id where c.code = 'north'")).n;
const seenBySouth = (await as(db, south, "select count(*)::int n from public.events"))[0].n;
const total = (await one("select count(*)::int n from public.events")).n;
ok(seenBySouth === total - northOnly, `South member sees South + shared events (${seenBySouth} of ${total})`);
ok((await as(db, owner, "select count(*)::int n from public.events"))[0].n === total, "owner sees every event");

console.log(fails ? `seed check: ${fails} failed` : "seed check: demo seed applies cleanly on the full migration chain");
process.exit(fails ? 1 : 0);
