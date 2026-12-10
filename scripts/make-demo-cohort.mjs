#!/usr/bin/env node
// Writes supabase/seed.sql: the demo cohort (24 invented members on the
// reserved domain cohort.example, events, trips, a nomination round, a survey,
// expertise-exchange offers, announcements), with dates relative to today.
//
//   npm run demo:seed            # then: supabase db reset
//
// The same data powers DEMO_MODE=1 (no database) via src/lib/demo/store.ts.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSeedSql } from "../src/lib/demo/seed-sql.ts";

const out = join(import.meta.dirname, "..", "supabase", "seed.sql");
writeFileSync(out, buildSeedSql(new Date()));
console.log(`wrote ${out}`);
