---
name: onboard-feature
description: Onboard a classmate's prototype (a design handoff or a working React/Next/AI-generated app, dropped as a zip or folder in intake/) into Cohort Hub as a real feature, following the repo's routing, nav and feature-flag, row-level-security migration, adapter and node:test conventions. Use when asked to port, ingest, translate or "onboard" an external prototype into this codebase.
---

# Onboard a prototype into Cohort Hub

The prototype decides **look, behavior and data shape**. The app decides **how** it is
implemented. Never ship the prototype as-is. Read `AGENTS.md` first.

## Steps

1. **Intake.** The bundle is in `intake/` (gitignored). List its files, read any README or
   handoff notes, and classify it: design handoff, functional app, or mixed.
2. **Brief.** Write `docs/proposals/<feature>.md`: what it is, what is new versus a restyle,
   route and nav label, data and who owns each row, pure logic to extract, what to drop.
3. **Map.** Turn the brief into a file list: migration name, flag key (= the route), route
   folder, `APP_PAGES` entry, `src/lib/<feature>.ts` plus its test, components.
4. **Ask before guessing.** Check with the owner on anything you shouldn't decide alone:
   who may read and write each row, admin versus member actions, the flag default, any new
   dependency, naming.
5. **Implement with the flag off.** Migration with RLS → pure logic and `node:test` → route and
   components wired to real data → `APP_PAGES` entry and a `feature_flags` row set to `false` →
   demo rows in `src/lib/demo/cohort.ts`.
6. **Verify.** `npm run lint && npm run typecheck && npm test`. If members could do something
   they must not, add a must-refuse script under `docs/sql/` and run it after the migration.
7. **Land.** Apply the migration before deploying the code (new code against an old schema
   fails). Admins see flagged-off pages, so the owner can preview in production; switch the
   flag on from Admin > Pages & visibility when ready.

## Non-negotiables

- No secrets or real people's data in committed files. Real seed data goes in gitignored
  `supabase/seed_private_*.sql` files; test data uses reserved domains.
- Reuse shared tables (`members`, `subjects`, ...); never seed an invented list into a table
  another feature owns.
- Navigation is one `APP_PAGES` entry; never hardcode a menu.
- A feature flag hides a page; row-level security protects the data. Don't confuse the two.
