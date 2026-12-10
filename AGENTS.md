# Working on Cohort Hub (for coding agents and humans)

<!-- BEGIN:nextjs-agent-rules -->
## This is NOT the Next.js you know

Next.js 16 has breaking changes: APIs, conventions and file structure may differ from your
training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing code,
and heed deprecation notices (for example, `src/proxy.ts` replaces `middleware.ts`).
<!-- END:nextjs-agent-rules -->

## Ground rules

- **Gate before you push:** `npm run lint && npm run typecheck && npm test`. CI adds `npm run build`.
  `sh scripts/install-hooks.sh` installs a pre-push hook that runs the first three.
- **Security lives in the database.** Every new table gets row-level security in its migration.
  A feature flag hides a page; it does not protect data. Never return rows from the
  service-role client (`createAdminClient`) to a member without an explicit check.
- **Pseudonymity is a feature.** Members must never be able to read who raised a topic, wrote a
  comment or cast a vote. Expose such tables to members through views that drop those columns.
- **Test data uses reserved domains only:** `example.com`, `example.org`, `example.edu`,
  `*.example`, `*.test` (RFC 2606/6761), e.g. `student01@cohort.example`. Real addresses come
  from env vars. `src/lib/reserved-test-addresses.test.ts` enforces this in `npm test`.
- **The sign-in domain is one setting:** `ALLOWED_EMAIL_DOMAIN`, read in `src/lib/email-domain.ts`.
  Domain checks take an optional `domain` argument so tests can inject their own.
- **Branding is one file:** `src/config/site.ts`.
- **Navigation is one list:** `APP_PAGES` in `src/lib/pages.ts`. The menu and the admin
  visibility panel derive from it.
- **No new npm dependencies** without a reason; the lockfile must resolve from registry.npmjs.org.
- **Migrations are append-only and idempotent** (`create ... if not exists`, guarded renames).
  If the demo cohort touches a new column, `src/lib/demo/seed-schema.test.ts` will tell you.

## Adding a feature

1. Migration with RLS policies, plus a `feature_flags` row set to `false`.
2. Pure logic in `src/lib/<feature>.ts` with a colocated `<feature>.test.ts` (`node:test`).
3. Route under `src/app/(app)/<feature>/`, guarded by `requirePageEnabled("/<feature>")`.
4. One entry in `APP_PAGES`.
5. If members could do something they must not, write a must-refuse SQL script in `docs/sql/`.
6. Add demo rows in `src/lib/demo/cohort.ts` so demo mode and the screenshots show it.

The Claude Code skill `.claude/skills/onboard-feature` walks through turning a classmate's
rough prototype into a feature this way.

## Demo mode

`DEMO_MODE=1` swaps the Supabase clients for `src/lib/demo/client.ts`, an in-memory stand-in
over the demo cohort. Use it for UI work and screenshots. Do not use it to reason about
security: the real rules are the SQL policies.
