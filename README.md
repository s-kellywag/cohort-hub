# Cohort Hub

> **About this repo:** a de-identified, generally adoptable version of a hub built for a real class. Classmates' names, emails and messages, the school's name and all course material are replaced with an invented demo cohort, and the sign-in domain and cohort details are configurable so any school or group can adopt it.

A private web app for one class (about 60 people) to coordinate outside the official school
tools: a shared calendar, trips with room lists, social events, pseudonymous topic nominations
and voting for the class reps, surveys, an expertise exchange and announcements. Only people
whose email is on an allowlist at one configured domain can sign in. It was built for a real,
globally spread class; this open edition runs on an invented demo cohort and any school or
group can point it at its own domain.

![Dashboard for the demo cohort](docs/screenshots/dashboard.png)

| Calendar | Nomination round |
|---|---|
| ![Calendar](docs/screenshots/calendar.png) | ![Topics and voting](docs/screenshots/topics.png) |
| **Admin: allowlist** | **Trip room list** |
| ![Admin allowlist](docs/screenshots/admin-allowlist.png) | ![Trip page](docs/screenshots/trip.png) |

All screenshots come from this repo running in demo mode with the invented "Demo Cohort 2027".

## Quick start

Needs Node 24.

### Option A: demo mode (no database, two minutes)

```bash
git clone <this repo> cohort-hub && cd cohort-hub
npm ci
npm run demo            # DEMO_MODE=1 next dev
```

Open http://localhost:3000, sign in as `student01@cohort.example` (an admin and the hub
owner) and enter the code `000000`. Try `student05@cohort.example` to see the member view.
Demo mode keeps two invented cohorts of one program in memory: "Demo Cohort 2027 – North"
(members 01 to 16) and "– South" (17 to 24; `student17` is its admin, `student20` a member).
It has 24 members (22 have signed in), six events, three trips (one shared by both cohorts),
a live nomination round, a survey and eight expertise offers. Nothing is emailed and nothing leaves your machine; changes reset when the
server restarts.

### Option B: a local Supabase (the real data layer, with row-level security)

Requires the [Supabase CLI](https://supabase.com/docs/guides/local-development) and Docker.

```bash
npm ci
npm run demo:seed         # writes supabase/seed.sql with dates relative to today
supabase start            # prints the local URL, anon key and service-role key
supabase db reset         # applies every migration, then the demo seed
cp .env.example .env.local
#   remove DEMO_MODE=1, paste the three Supabase values from `supabase start`
npm run dev
```

Sign in as `student01@cohort.example`. The one-time code arrives in the local mail catcher
(Inbucket) at http://localhost:54324.

### Checks

```bash
npm run lint && npm run typecheck && npm test && npm run build
npm run test:rls   # every migration on an in-memory Postgres, cohort isolation checks, demo seed
```

GitHub Actions runs the same gate on every push and pull request
(`.github/workflows/ci.yml`).

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|HTTPS| P[proxy.ts<br/>login wall]
  P --> RSC[Next.js App Router<br/>Server Components + Server Actions]
  RSC --> DAL[DAL guards<br/>requireMember / requireAdmin<br/>feature flags]
  DAL --> SB[(Supabase Postgres<br/>row-level security on every table)]
  RSC --> AUTH[Supabase Auth<br/>email one-time code]
  AUTH -->|trigger: allowlisted address only| SB
  RSC -->|ICS in| LMS[LMS calendar feed]
  RSC -->|ICS out| CAL[Members' calendar apps]
  RSC -.DEMO_MODE=1.-> MEM[(In-memory demo cohort)]
```

- **Next.js 16 App Router**, TypeScript, Tailwind. Pages are Server Components; every write is
  a Server Action that re-checks the member on the server.
- **Supabase Auth, passwordless.** Members type a one-time code from their email (a code, not
  a clicked link, because corporate mail scanners pre-open links and burn single-use tokens).
- **Domain allowlist in three layers.** The login form refuses any address outside
  `ALLOWED_EMAIL_DOMAIN`; a code is only sent to addresses on the admin-managed allowlist (and
  the reply is the same either way, so nobody can probe who is a member); a database trigger
  creates a `members` row only for allowlisted addresses.
- **Row-level security on every table.** The app's default client runs as the signed-in
  member, so Postgres decides what each person can read. Topic authors and voters are hidden
  behind views that drop those columns.
- **Several cohorts per deployment.** Each member belongs to one cohort; content is one
  cohort's or shared with all. Cohort admins run their own cohort and can post to every
  cohort; a hub owner manages them all. Enforced by row-level security and tested on a real
  Postgres engine: [docs/MULTI_COHORT.md](docs/MULTI_COHORT.md).
- **Feature flags** (`feature_flags` table, Admin > Pages & visibility) switch whole modules
  on or off per cohort; admins always see everything, so a new page can be previewed before
  members see it. Pages can also be archived (hidden from menus) and restored.
- **Calendars.** An LMS ICS feed is read in; each member gets a private ICS subscribe link
  out, with events, trip activities and expertise-exchange sessions.

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/SECURITY.md](docs/SECURITY.md).

## How Claude built it

- **A written brief first.** The organizer wrote a prescriptive brief for "a Claude agent
  team": goals, roles, a security model, acceptance criteria and phases. It is kept, with the
  school details removed, as [PROJECT_BRIEF.md](PROJECT_BRIEF.md).
- **Claude Code agents built it feature by feature.** Phase 0 (auth and allowlist), then
  calendars, trips, nominations and voting, announcements, and later surveys, class-time polls,
  meeting scheduling and the expertise exchange. Nearly 90% of the original repository's
  commits (June to December 2026) are co-authored by Claude. From the second week on, each new
  feature landed behind a feature flag, switched off, with its own migration, row-level security
  policies and `node:test` unit tests for the pure logic; the first features got flags and tests
  retrofitted.
- **A separate QA pass for security.** Privacy rules were checked by SQL scripts that sign in
  as a member and try every forbidden action, expecting each to be refused (see
  [docs/sql/](docs/sql) and [docs/TESTING.md](docs/TESTING.md)). Later privacy-sensitive
  features, like surveys, came with such a script, run after the migration and before the
  feature was switched on.
- **A Skill for repeat work.** Classmates can send rough prototypes of features they want (the
  expertise exchange started as one);
  [.claude/skills/onboard-feature](.claude/skills/onboard-feature/SKILL.md) is the Claude Code
  skill that turns one into a real feature using the repo's conventions.
- **This open edition** was made by a Claude Code build agent from an allowlisted export of
  the private repo (fresh history, nothing copied by default): it removed course material and
  every school detail, turned the sign-in domain into a setting, added the demo cohort and
  demo mode, and took these screenshots. A private-terms scanner then checked the export for
  anything private before it was committed.
- **What a human decided:** what the app is for and for whom, every privacy rule (pseudonymous
  topics, private votes, who is an admin), which features shipped and when they were switched
  on, and what went into this public edition.

Claude products used: Claude Code (agents, sub-agents and a Skill).

## Configure it for your group

| Setting | Where | Notes |
|---|---|---|
| Sign-in domain | `ALLOWED_EMAIL_DOMAIN` env var | Bare domain, e.g. `school.example`. Validated at build and server start; defaults to `cohort.example`. |
| Name, cohort, badge, colors, logo, time zone | `src/config/site.ts` | Top bar, page titles, login page, emails and calendar feeds read it. Swap `public/logo.svg`. |
| Modules on/off | Admin > Pages & visibility | Backed by the `feature_flags` table. |
| LMS link and calendar feed, group chat link | Admin > Links & LMS | Stored in `app_config`; no redeploy needed. |
| Members | Admin > Add members | Paste addresses; only the allowed domain is accepted. The hub owner picks each address's cohort. |
| Cohorts | SQL, see [docs/MULTI_COHORT.md](docs/MULTI_COHORT.md) | The first cohort is created for you; there is no screen for adding more yet. |
| Section labels (F1/F2) | `src/config/site.ts` (`sections`) | Each member has one section per subject for the year. |
| Subjects in the demo | `DEMO_SUBJECTS` in `src/lib/demo/cohort.ts` | Loaded for every demo cohort; edit to your program's subjects. |
| Staging test sign-in domain | `STAGING_SIGNIN_EMAIL_DOMAIN` env var | Optional second domain for test accounts; ignored when `VERCEL_ENV=production`. |
| Email sending | `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | `console` (default) only logs. |

All variables are listed in [.env.example](.env.example). Deploying: [docs/DEPLOY.md](docs/DEPLOY.md).

## Privacy model

- Members see names of classmates across every cohort, never their email addresses or roles.
  Profiles stay within the cohort; a WhatsApp number is shown to the member's own cohort,
  every cohort, or the cohorts they choose.
- Archived members' content is hidden and left out of every count.
- Topic nominations and comments never show their author to members; admins can see authorship
  for moderation only.
- Individual votes are private to the voter; everyone sees totals.
- Survey answers are visible to admins with names; classmates only see results of closed
  surveys, as counts.
- Personal calendar links and LMS feeds are private and resettable.

## Limits and known issues

- `supabase db reset` itself was not run while preparing this edition (the build machine has
  no Supabase CLI or Docker). Instead `npm run test:rls` applies every migration and the demo
  seed to PGlite, an in-memory build of Postgres, with stubs for Supabase's `auth` and
  `storage` schemas. Supabase-hosted behavior (sending codes, storage uploads) is not covered.
- Demo mode emulates the row-level-security outcomes the pages rely on, in JavaScript. It is a
  tour, not a security boundary, and must never be enabled on a real deployment.
- Cohorts are added with SQL; there is no screen for it, and one sign-in domain covers every
  cohort. Brand colors in components are Tailwind arbitrary values derived from the brand blue; `site.ts` controls names, logo and the main accent but not every shade.
- The `/residentials` route and table keep their original name; the interface calls them Trips.
- No browser end-to-end tests yet; unit tests cover pure logic, and `tests/rls` plus the SQL
  scripts in `docs/sql` cover the policies.
- The screenshots predate the multi-cohort build: they show one cohort, without the cohort
  badge in the top bar.

## License

[MIT](LICENSE). The demo cohort is invented; any resemblance to real people is accidental.
