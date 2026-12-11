# Testing

## The gate

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

CI: `.github/workflows/ci.yml` is a GitHub Actions workflow that runs all four on every push and pull request.
Copy it to `.github/workflows/ci.yml` to switch it on. The pre-push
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

Unit tests prove logic, not data isolation. The policies are checked with SQL scripts in
`docs/sql/`:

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
`seed-schema.test.ts` and by the in-memory demo, not by a live `db reset` (see the README's
known issues).

## Manual smoke test in demo mode

`npm run demo`, then sign in as `student01@cohort.example` (admin) and
`student05@cohort.example` (member), code `000000`, and visit each page in the menu. As the
member, confirm the Admin page redirects and that topics show no author.

## Next steps

- An automated RLS suite in `node:test` against a local stack (sign in as two members and an
  admin; assert isolation and pseudonymity for every table).
- A few Playwright journeys: login wall, voting, admin gating, calendar token.
