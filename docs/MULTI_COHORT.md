# Several cohorts on one deployment

One Cohort Hub deployment can serve several cohorts of the same program. Each member belongs
to exactly one cohort. Content belongs to one cohort, or to every cohort when its `cohort_id`
is empty.

## What a member sees

- Their own cohort's events, trips, key dates, topics, announcements, surveys, resources,
  subjects, class days and working groups, plus anything shared with every cohort.
- Classmates' names across the whole program (so shared features such as the expertise
  exchange work across cohorts). Profiles (time zone, home city, working hours) and F1/F2
  sections stay within the cohort.
- A WhatsApp number follows its owner's choice on the Profile page: their own cohort (the
  default), every cohort, or the cohorts they pick.
- Nothing written by an archived member: their topics, comments, RSVPs, stays, survey
  answers and votes are hidden and left out of every count.

## Roles

| Role | Can |
|---|---|
| Member | Use their cohort's pages. |
| Cohort admin | Manage their own cohort (allowlist, members, settings, page switches, key dates, trips, subjects, surveys, topics). Post announcements, key dates and trips to their cohort or to **all cohorts**. Read feedback from every cohort. See who the hub owner is, read-only. |
| Hub owner (`members.is_owner`) | Everything, for every cohort; picks the cohort when inviting. |

## How it is enforced

Row-level security does the work; the app adds no trust of its own. The migrations
`supabase/migrations/20261211000001` to `...000004` add:

- a `cohorts` table, `members.cohort_id`, `members.is_owner`, and `cohort_id` on every
  cohort-owned table. On an existing database every row is backfilled to the first cohort, so
  a single-cohort hub sees no change.
- helpers: `my_cohort()`, `can_see_cohort(c)` (own cohort, shared rows, or the owner),
  `can_admin_cohort(c)` (the owner, or an admin of that cohort), `can_post_to(c)`, and
  `hub_owners()`.
- per-cohort `app_config` and `feature_flags`, keyed by `(cohort_id, key)`.
- restrictive policies that hide archived members' rows, and views (`topics_feed`,
  `cohort_members`, `class_days_member`, `survey_option_counts`) that apply the same rules.

Server code that uses the service-role client filters by cohort explicitly
(`src/lib/cohort-scope.ts`, `src/lib/cohorts-server.ts`).

## Proof

`npm run test:rls` applies every migration from scratch to an in-memory Postgres
([PGlite](https://pglite.dev)), re-applies the multi-cohort migrations to show they are
idempotent, signs in as members, admins and the owner of two cohorts, and checks each rule
above (`tests/rls/cohort-isolation.mjs`). It then loads the demo seed on top and checks a
South member sees only South and shared rows (`tests/rls/seed-applies.mjs`). CI runs both.

## Adding a cohort

There is no screen for it yet. Insert a row, then invite people into it from Admin as the
hub owner:

```sql
insert into public.cohorts (code, name, badge, sort_order)
values ('south', 'Class of 2027 – South', 'SOUTH 27', 2);
```

The first cohort is created by the migrations (code `main`); rename it the same way. Make
yourself the hub owner with `update public.members set is_owner = true where email = '...'`.

## Not built

- A screen to create and rename cohorts.
- Per-cohort sign-in domains: `ALLOWED_EMAIL_DOMAIN` covers the whole deployment.
- Sections stay F1/F2 for every cohort; their labels are set in `src/config/site.ts`.
