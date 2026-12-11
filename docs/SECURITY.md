# Security model

## Who can get in

Three independent layers, so one mistake does not open the app:

1. **Domain check.** The login action refuses any address outside `ALLOWED_EMAIL_DOMAIN`
   before calling the auth provider (`src/app/login/schema.ts`; test:
   `src/app/login/schema.test.ts`).
2. **Allowlist.** A one-time code is sent only if the address is on the admin-managed
   `allowlist` with status `active`. The response is identical either way, so the form cannot
   be used to discover who is a member.
3. **Database trigger.** `on_auth_user_created` creates a `public.members` row only for an
   active allowlisted address. Every policy keys off `members`, so an auth account without a
   members row can read nothing.

Revoking a member: set their allowlist entry to revoked and archive or remove the member;
`requireMember()` rejects archived members on the next request.

## Passwordless sign-in

Supabase Auth email one-time codes; no passwords are stored. A typed code is used instead of
a magic link because some organizations' mail security pre-opens links and consumes
single-use tokens.

## `ALLOWED_EMAIL_DOMAIN`

- Set as an environment variable; a bare domain such as `school.example`.
- Parsed and validated in `src/lib/email-domain.ts` (`parseAllowedDomain`): anything with `@`,
  a scheme, a path, spaces or no dot is rejected, which fails `next build` and server start.
- Defaults to `cohort.example`, a reserved domain, so a fresh clone accepts no real addresses.
- Inlined into the browser bundle by `next.config.ts`, so client and server always agree.

## Row-level security

- Enabled on every table. Members read their own cohort's data and data shared with every
  cohort (`can_see_cohort()`); members write only their own rows; admin writes are checked
  with `can_admin_cohort()`, which allows an admin their own cohort and shared rows, and the
  hub owner every cohort. Details and tests: [MULTI_COHORT.md](MULTI_COHORT.md).
- **Archived members:** `requireMember()` rejects them, and restrictive policies hide what
  they wrote from every list and count.
- **Pseudonymity:** members read topics and comments only through views without the author;
  base tables (with `created_by` / `member_id`) are readable by admins only, for moderation.
- **Private votes:** a member reads only their own `votes` rows; everyone reads totals through
  `topic_vote_counts` and `topic_vote_breakdown`.
- **Surveys:** answers are readable by their author and admins; members see counts for closed
  surveys only.
- **Calendar feed:** `/api/calendar/[token]` is public by design (calendar apps can't sign
  in) and authorized by a per-member random token that the member can reset.
- The service-role key is server-only (`src/lib/env.ts` imports `server-only`).

`npm run test:rls` checks the cohort rules on an in-memory Postgres in CI. Must-refuse scripts in `docs/sql/` sign in as a member inside a transaction, attempt every
forbidden action, report PASS/FAIL, and roll everything back.

## Secrets

Only environment variables; `.env*` is gitignored except `.env.example`, which holds blanks.
No project IDs, keys or real addresses are in the repo. `src/lib/reserved-test-addresses.test.ts`
fails the test run if any non-reserved email address appears in source, docs or SQL.

## Demo mode is not a security boundary

`DEMO_MODE=1` replaces the database with an in-memory store and accepts the code `000000`.
Never set it on a real deployment.

## Reporting

Open a private security advisory on the repository rather than a public issue.
