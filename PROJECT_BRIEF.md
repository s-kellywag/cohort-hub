# Cohort Hub: the brief Claude agents built from

> This is the brief the class organizer wrote before any code existed, lightly edited for the
> open edition: the school, the class and every person are removed, and notes in *italics* say
> where the built app ended up differing. It was written to be executed by a team of Claude
> agents, so it is prescriptive about architecture and acceptance criteria, and explicit about
> what the owner must provide.

A private, controlled-access web app for one class (about 60 people, spread across many
countries, with a few in-person trip weeks a year). One source of truth for key dates, the
LMS calendar, who is staying where on trips, and the topics the class wants its reps to raise
with the program office.

---

## 1. Goals and non-goals

**Goals**
- One place the class checks for key dates and the live LMS calendar.
- Make a spread-out class feel connected: coordinate stays and meetups around the trip weeks.
- Give every classmate a real voice: nominate topics for the class reps, vote, and *see the
  outcome* once the reps take them to the program office.
- Strictly limited to verified members of the class.

**Non-goals (v1)**
- Not a replacement for the LMS (link to it and read from it; don't rebuild it).
- Not a chat app (the class already has group chats).
- No public or shareable-link access of any kind.

## 2. Users, roles and access

- About 60 members; plan for up to 100 (*later 200, for larger classes*).
- Everyone has an address at the school's email domain (*now the `ALLOWED_EMAIL_DOMAIN` setting*).
- Two roles:
  - `member`: read everything; nominate, vote, RSVP, post stays and trip events.
  - `admin`: the owner and the two class reps. Everything members can do, plus run the
    nomination process, post announcements, manage the allowlist and roles, and edit key dates
    and trips. "Rep" and "admin" are one role on purpose: a separate rep role adds complexity
    without benefit at this size.
- *Built later: one deployment serves several cohorts of the same program. Each cohort has its
  own admins; one hub owner spans every cohort. See
  [docs/MULTI_COHORT.md](docs/MULTI_COHORT.md).*

## 3. Architecture

| Layer | Choice | Why |
|---|---|---|
| Framework | Next.js (App Router, TypeScript) | Mainstream, well documented, easy handoff. |
| Hosting | Vercel | Zero-ops deploys, HTTPS by default. |
| Database, auth, storage | Supabase (Postgres, Auth, Storage, row-level security) | One managed service covers auth, data, uploads and per-row security. |
| Email | A transactional email provider | Passwordless sign-in and notices. |
| Calendar UI | FullCalendar | Renders the calendars; reads ICS feeds. |

Keep auth, database and email behind thin adapters so any one can be swapped without
rewriting features.

## 4. Security model (the most important section)

**Authenticate identity first, then authorize. Never rely on a secret URL.**

1. An **allowlist table** of permitted addresses, managed by admins.
2. Sign-in: the member enters their address; if it is allowlisted, send a one-time code; if not,
   show the same neutral message ("if you're a member, a code is on its way"). Never reveal
   who is on the allowlist.
3. No passwords stored, ever.
4. Enforce membership in two places: at sign-in, **and** at the data layer with row-level
   security, so a leaked public key can't read class data without a valid member session.

Hard requirements: login wall on everything except the sign-in screen; role checks on the
server, never only hidden in the interface; uploads scoped to members and size-limited; secrets
in environment variables, never the repo; admins can revoke a member.

Upgrade path (document, don't build in v1): school single sign-on, if the school's identity
provider allows registering an app. See [docs/SSO_UPGRADE.md](docs/SSO_UPGRADE.md).

## 5. Features

### v1, must ship
1. **Dashboard and calendar.** Next key dates and this week's LMS events without clicking; a
   persistent link to the LMS; trip weeks visually anchored.
2. **Trip coordination.** Per trip week: who is staying where, who is open to sharing a room,
   and dinners and outings to propose and RSVP to, on one page.
3. **Social events.** A calendar of class events; create one and RSVP in a click.
4. **Topic nominations and voting, with a closed loop.** Any member nominates a topic.
   Nominations and comments are **pseudonymous**: authorship is never exposed to members through
   the interface or the API, only to admins for moderation, and this is enforced at the data
   layer. Each topic moves through Raised → Under discussion → Taken to admin → Resolved, with
   an outcome everyone can read; voters are notified when it changes.
   *Built differently: the brief asked for a capped number of votes per voting cycle. After
   the first rounds the class preferred one Yes / Abstain / No vote per topic, so cycles were
   dropped; individual votes stay private and only totals are shown.*
5. **Announcements** from the reps, on the dashboard.
6. **Admin console.** Add and remove members, assign roles, without touching code.

### Backlog (built later, behind feature flags)
Surveys, class-time preference polls, meeting scheduling across time zones for working groups,
class-section switch requests, an expertise exchange (classmates teach each other), a
link-sharing shelf, in-app feedback, and a "contribute a feature" page for classmates'
prototypes. *Also built later: several cohorts per deployment, with trips, key dates and
announcements shared with "All cohorts" or kept to one; archiving and restoring pages; one
F1/F2 section per member for the year. Not built: a travel map and an email digest.*

## 6. Data model sketch

`members` (minimal: no directory), `allowlist`, `key_dates`, `residentials` (trip weeks),
`stays`, `residential_events`, `events`, `rsvps`, `topics` (author never exposed to members),
`votes`, `comments` (author pseudonymous), `announcements`, `notifications`. Row-level security
on every table; writes to status, outcomes and announcements require `admin`.

## 7. Delivery plan for the agent team

0. Scaffold and auth: only allowlisted addresses can sign in.
1. Calendars and dashboard.
2. Trip coordination.
3. Nominations and voting.
4. Announcements, admin polish and a plain-English runbook.

Each phase is working, deployed and demoable before the next begins.

## 8. Maintenance and handoff

A plain-English runbook; all routine config (key dates, LMS link, trips) editable in the admin
interface with no code edits; the SSO upgrade documented for a future class.

## 9. What the owner must provide

The LMS calendar feed and link; the class allowlist; a sender address for sign-in codes; who
the reps are; the trip week dates; branding (optional).
