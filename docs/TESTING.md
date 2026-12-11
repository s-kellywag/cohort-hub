# Testing

## The gate

```bash
npm run lint && npm run typecheck && npm test && npm run build
npm run test:rls
```

CI: `.github/workflows/ci.yml` runs all five on every push and pull request. The pre-push
hook (`sh scripts/install-hooks.sh`) runs the first three.

## Unit tests (`node:test`, no extra dependencies)

`npm test` runs every `src/**/*.test.ts` with Node's built-in runner and type stripping, in
well under a second. Tests sit next to the code they cover. What they cover:

- **Sign-in domain:** parsing and validating `ALLOWED_EMAIL_DOMAIN`, the domain check, and a
  login refused from another domain (`src/lib/email-domain.test.ts`,
  `src/app/login/schema.test.ts`). The suite passes with any valid domain:
  `ALLOWED_EMAIL_DOMAIN=school.test npm test`.
- **Admin:** allowlist parsing and the signed-in-members view.
- **Voting, switches, class-time polls, scheduling time zones, surveys** (validation,
  conditional questions, closing times), **expertise exchange** (date voting, sessions,
  reschedules), **ICS** output, **resources**, **page visibility**.
- **Demo cohort:** its shape and reserved addresses (`src/lib/demo/cohort.test.ts`), and
  `src/lib/demo/seed-schema.test.ts`, which proves without a database that every table and
  column the demo seed writes is created by the migration chain, and that no migration
  references the removed course modules.
- **Repository guard:** `src/lib/reserved-test-addresses.test.ts` fails if any email address
  outside the reserved test domains appears in source, docs, scripts or SQL.

Conventions: one behavior per `test()`, named as a sentence; test data on reserved domains
(`student01@cohort.example`); date-sensitive tests pin their dates.

## Database: row-level security

Unit tests prove logic, not data isolation. `npm run test:rls` (no Docker, no keys) applies
every migration in order to [PGlite](https://pglite.dev), an in-memory Postgres, with small
stubs for Supabase's `auth` and `storage` schemas (`tests/rls/boot.mjs`):

- `tests/rls/cohort-isolation.mjs`: re-applies the multi-cohort migrations to prove they are
  idempotent, then signs in as members, admins and the owner of two cohorts and checks 135
  rules: what each can read and write in every cohort-owned table, per-cohort settings and
  page switches, WhatsApp visibility, and archived members' content hidden from lists and
  counts.
- `tests/rls/seed-applies.mjs`: loads the demo seed on top and checks both demo cohorts landed
  and stay apart.

The older policies are also checked with SQL scripts in `docs/sql/` (written before the
multi-cohort build; run them on a single-cohort database):

- `*-verify-migration.sql`: read-only checks that a migration landed (tables, columns,
  policies, triggers).
- `*-must-refuse.sql`: impersonates a signed-in member inside one transaction
  (`set local role authenticated` plus the JWT claims Supabase sets), attempts every forbidden
  action, and raises a report of PASS/FAIL lines, which also rolls everything back.

Run them against a local stack (`supabase start`, `supabase db reset`) or a staging project,
never against production data you care about.

## Local database with the demo cohort

```bash
npm run demo:seed && supabase db reset
```

applies every migration and then the demo seed. This edition's seed was verified by
`seed-schema.test.ts`, by `tests/rls/seed-applies.mjs` on PGlite and by the in-memory demo,
not by a live `db reset` (see the README's known issues).

## Manual smoke test in demo mode

`npm run demo`, then sign in as `student01@cohort.example` (admin and hub owner),
`student05@cohort.example` (North member), `student17@cohort.example` (South admin) and
`student20@cohort.example` (South member), code `000000`, and visit each page in the menu. As
a member, confirm the Admin page redirects and that topics show no author. As the South
member, confirm only South and shared events, trips and announcements appear.

## Next steps

- Port the `docs/sql` scripts into `tests/rls` so every policy, not only the multi-cohort
  ones, runs in CI.
- A few Playwright journeys: login wall, voting, admin gating, calendar token.
