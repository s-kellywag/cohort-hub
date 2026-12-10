# Future work: several cohorts on one deployment

Status: design note, not built. Cohort Hub serves **one cohort per deployment** today.

## Why it is single-cohort today

- `members` and `allowlist` carry one global `role`; `is_member()` and `is_admin()` take no cohort.
- Every row-level-security policy asks "is this person a member/admin?", not "a member/admin of
  *which* cohort?"
- `feature_flags` and `app_config` are global: one LMS feed, one set of pages for everyone.
- Class sections for switch requests are two fixed values (`F1`, `F2`).
- Server code that uses the service-role client skips row-level security, so each of those
  call sites would need a manual cohort filter. That is the most likely place for a leak.

Adding a second cohort without changes would show every cohort's topics, events, stays and
announcements to everyone, and make each new cohort's admins admins over all of them.

## Recommended shape: one deployment, a cohort on everything

| | One shared deployment (recommended) | One copy per cohort |
|---|---|---|
| Upkeep | one codebase, one database to migrate | N databases to migrate in step |
| Isolation | enforced by row-level security; must be built and tested carefully | physical; simpler to reason about |
| Cross-cohort features (e.g. an expertise exchange for the whole program) | possible | impossible |

1. A `cohorts` table and a membership table (member, cohort, role). Roles become per cohort; a
   program owner role spans all cohorts.
2. A nullable `cohort_id` on content tables. Empty means *all cohorts*, set means *that cohort
   only*, which covers both shared and cohort-only announcements, events and surveys. Calendar
   tables (key dates, trips, class days) are always per cohort.
3. Policies become "visible if `cohort_id` is empty or is one of my cohorts", and `is_admin()`
   becomes `is_cohort_admin(cohort)`.
4. `feature_flags` keyed by (cohort, page) and a per-cohort `app_config`.
5. Sections become per-cohort data instead of a fixed check constraint.
6. `ALLOWED_EMAIL_DOMAIN` becomes a list, or a per-cohort domain.

## Doing it safely

- **First, an isolation test harness:** sign in as a member of cohort A and prove they can read
  nothing of cohort B, for every table.
- Migrate in additive, idempotent phases, backfilling every existing row to the first cohort so
  it sees no change: (1) cohorts, memberships and backfill; (2) cohort-scoped policies table by
  table, each with isolation tests; (3) per-cohort flags and config; (4) admin screens for
  cohort admins; (5) a pilot cohort; then the rest.
- Rehearse each phase on a separate staging project with fictional members before production.
- Move sign-in email to a transactional sender on a verified domain before onboarding a second
  cohort: inviting 60 to 80 people in a day can hit the auth email rate limits.

## Open privacy question

Shared features make classmates visible outside their own cohort. Suggested default: names
visible program-wide inside shared features; contact numbers and stays visible only within
one's own cohort unless the member opts in.
