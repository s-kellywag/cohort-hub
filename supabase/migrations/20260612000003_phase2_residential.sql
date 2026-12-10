-- ============================================================================
-- Cohort Hub — Phase 2: residential coordination (stays + events)
-- ============================================================================
-- Per residential week, members post where they're staying (and whether they're
-- open to sharing) and propose/RSVP to in-person gatherings (brief §5.2).
-- RSVPs reuse the existing `rsvps` table with subject_type='residential_event'.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Member-visible names view. Coordination needs real names ("who's at my hotel",
-- "who's going"), but `members` is otherwise private (own-row + admin). This view
-- exposes ONLY id + name, and only to callers who are themselves members
-- (is_member() guard) — not a full directory, just enough to coordinate.
-- ----------------------------------------------------------------------------
-- drop+create (not OR REPLACE): a later migration adds a `whatsapp` column to
-- this view, so a re-run of the full script must be able to reshape its columns.
drop view if exists public.cohort_members;
create view public.cohort_members
with (security_invoker = off) as
  select m.id, m.name
  from public.members m
  where m.archived_at is null
    and public.is_member();

revoke all on public.cohort_members from anon;
grant select on public.cohort_members to authenticated;

-- ----------------------------------------------------------------------------
-- Accommodation: where each member is staying for a given residential week.
-- ----------------------------------------------------------------------------
create table if not exists public.stays (
  id             uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials (id) on delete cascade,
  member_id      uuid not null references public.members (id) on delete cascade,
  place          text not null,            -- hotel / area
  check_in       date,
  check_out      date,
  open_to_share  boolean not null default false,
  notes          text,
  created_at     timestamptz not null default now(),
  unique (residential_id, member_id)        -- one stay per member per week
);
create index if not exists stays_residential_idx on public.stays (residential_id);

-- ----------------------------------------------------------------------------
-- In-person events during a residential week (dinners, study sessions, trips).
-- ----------------------------------------------------------------------------
create table if not exists public.residential_events (
  id             uuid primary key default gen_random_uuid(),
  residential_id uuid not null references public.residentials (id) on delete cascade,
  title          text not null,
  description    text,
  place          text,
  starts_at      timestamptz not null,
  headcount_cap  int,
  created_by     uuid not null references public.members (id) on delete cascade,
  created_at     timestamptz not null default now()
);
create index if not exists residential_events_residential_idx
  on public.residential_events (residential_id);

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.stays              enable row level security;
alter table public.residential_events enable row level security;

-- stays: members read all; each member manages only their own.
drop policy if exists stays_select on public.stays;
create policy stays_select on public.stays
  for select to authenticated using (public.is_member());
drop policy if exists stays_insert on public.stays;
create policy stays_insert on public.stays
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists stays_update on public.stays;
create policy stays_update on public.stays
  for update to authenticated
  using (member_id = auth.uid() or public.is_admin())
  with check (member_id = auth.uid() or public.is_admin());
drop policy if exists stays_delete on public.stays;
create policy stays_delete on public.stays
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

-- residential_events: members read all; any member creates (as themselves);
-- creator or admin edits/deletes.
drop policy if exists residential_events_select on public.residential_events;
create policy residential_events_select on public.residential_events
  for select to authenticated using (public.is_member());
drop policy if exists residential_events_insert on public.residential_events;
create policy residential_events_insert on public.residential_events
  for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists residential_events_update on public.residential_events;
create policy residential_events_update on public.residential_events
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
drop policy if exists residential_events_delete on public.residential_events;
create policy residential_events_delete on public.residential_events
  for delete to authenticated using (created_by = auth.uid() or public.is_admin());
