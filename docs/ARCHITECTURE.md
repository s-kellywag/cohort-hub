# Architecture

## Request path

```mermaid
sequenceDiagram
  participant U as Member's browser
  participant P as src/proxy.ts
  participant S as Server Component / Action
  participant D as DAL guards (src/lib/auth, src/lib/flags)
  participant DB as Supabase Postgres (RLS)
  U->>P: GET /topics
  P->>P: session cookie present? else redirect /login
  P->>S: render
  S->>D: requirePageEnabled("/topics")
  D->>DB: members row for auth.uid() (RLS: own row)
  D-->>S: member (or redirect)
  S->>DB: select from topics_feed (view without author)
  DB-->>S: rows this member may see
  S-->>U: HTML
```

1. **`src/proxy.ts`** (Next.js 16's successor to middleware) is an optimistic login wall: no
   session, no page. It does not decide membership.
2. **DAL guards** in `src/lib/auth/index.ts` (`requireMember`, `requireAdmin`) and
   `src/lib/flags.ts` (`requirePageEnabled`) run in every page and Server Action.
3. **Postgres row-level security** is the real boundary. The default client
   (`src/lib/db/server.ts`) runs as the signed-in member. The service-role client
   (`src/lib/db/admin.ts`) bypasses RLS and is used only for the pre-sign-in allowlist check,
   admin operations after an admin check, notifications fan-out, and the token-authorized
   calendar feed.

## Code map

| Path | What |
|---|---|
| `src/app/login`, `src/app/auth` | Two-step sign-in (address, then one-time code) and the auth callback. |
| `src/app/(app)/*` | One folder per module: dashboard, calendar, events, residentials (Trips), topics, scheduling, expertise-exchange, switches, class-time, surveys, resources, announcements, feedback, notifications, profile, contribute, about, admin. |
| `src/app/api/calendar/[token]` | Per-member ICS subscribe feed, authorized by an unguessable token. |
| `src/lib` | Pure logic (with colocated `*.test.ts`) and server helpers. |
| `src/lib/email-domain.ts` | `ALLOWED_EMAIL_DOMAIN` (plus the optional staging test domain): parsing, validation, the domain check. |
| `src/lib/cohort-scope.ts`, `src/lib/cohorts-server.ts` | Cohort helpers: audience choice ("All cohorts"), WhatsApp scope, cohort filters for service-role reads. |
| `src/config/site.ts` | Branding and cohort settings. |
| `src/lib/pages.ts` | `APP_PAGES`, the single navigation and feature-flag registry. |
| `src/lib/demo/` | Demo cohort, SQL seed builder, in-memory store and client for `DEMO_MODE`. |
| `supabase/migrations` | The schema, policies, views and triggers, in order. |
| `supabase/seed.sql` | Generated demo seed (`npm run demo:seed`). |
| `docs/sql` | Must-refuse and verify scripts for row-level security. |
| `tests/rls` | Every migration on PGlite (in-memory Postgres), cohort isolation checks, demo seed check (`npm run test:rls`). |

## Data model (main tables)

- People: `cohorts`; `allowlist` (address, role, status, cohort), `members` (minimal record
  created by a trigger on `auth.users` for allowlisted addresses only, with `cohort_id`,
  `is_owner` and the WhatsApp visibility choice). Cohort-owned tables carry `cohort_id`;
  empty means every cohort. See [MULTI_COHORT.md](MULTI_COHORT.md).
- Calendar: `key_dates`, `events`, `rsvps`, `residentials` (trip weeks), `stays`,
  `residential_events`; LMS ICS read at request time and cached.
- Voice: `topics`, `votes` (one per member per topic: Yes / Abstain / No), `comments`,
  `admin_meetings`, `notifications`; member-facing views `topics_feed`, `comments_feed`,
  `topic_vote_counts`, `topic_vote_breakdown` carry no author or voter.
- Surveys: `surveys`, `survey_questions`, `survey_options`, `survey_responses`,
  `survey_answers`, with triggers that refuse answers after closing and lock a survey's shape
  once answered; `survey_option_counts` gives members counts only.
- Scheduling: `subjects`, `groups`, `group_members`, `member_sections`, `class_days`,
  `switch_requests`, `timeslot_polls`, `timeslot_responses`.
- Expertise exchange: `exchange_boxes`, `exchange_experts`, `exchange_attendees`,
  `exchange_dates`, `exchange_votes`, `exchange_sessions`, `exchange_session_rsvps`,
  `exchange_session_log`.
- Settings: `feature_flags`, `app_config`. Other: `announcements`, `announcement_comments`,
  `resources` (links), `feedback`.

## Demo mode

`DEMO_MODE=1` makes `createClient()` and `createAdminClient()` return `DemoClient`
(`src/lib/demo/client.ts`): the query-builder subset the app uses, over tables built from
`src/lib/demo/cohort.ts`, with the member-facing views computed the same way the SQL views are.
A cookie holds the signed-in demo member; the code is `000000`. The LMS feed is a generated ICS
parsed by the real parser. Everything else (pages, actions, guards) is the production code.
