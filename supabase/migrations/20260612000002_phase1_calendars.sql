-- ============================================================================
-- Cohort Hub — Phase 1: key dates, residentials, social events, RSVPs,
-- and admin-editable app config (LMS link + ICS feed URL).
-- ============================================================================
-- RLS principle (brief §6): all reads require a member session; writes to
-- config / key_dates / residentials require admin; members create social events
-- and manage their own RSVPs.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- App config — editable from the admin UI, so routine changes need no code
-- (brief §8). Holds LMS_LINK and LMS_ICS_URL.
-- ----------------------------------------------------------------------------
create table if not exists public.app_config (
  key         text primary key,
  value       text not null default '',
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.members (id) on delete set null
);

insert into public.app_config (key, value) values
  ('LMS_LINK', ''),
  ('LMS_ICS_URL', '')
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- Key academic dates (current + upcoming courses). `is_residential` flags the
-- tentpole weeks for visual anchoring.
-- ----------------------------------------------------------------------------
create table if not exists public.key_dates (
  id              uuid primary key default gen_random_uuid(),
  title           text not null,
  course          text,
  date            date not null,
  type            text,
  is_residential  boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists key_dates_date_idx on public.key_dates (date);

-- ----------------------------------------------------------------------------
-- The 4 in-person residential weeks. Anchors the calendar and (Phase 2) the
-- coordination page.
-- ----------------------------------------------------------------------------
create table if not exists public.residentials (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  location    text,
  start_date  date not null,
  end_date    date not null,
  sort_order  int not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists residentials_start_idx on public.residentials (start_date);

-- ----------------------------------------------------------------------------
-- General social events calendar (brief §5.3). Residential-week events live on
-- the Phase 2 page; these are cohort-wide/ongoing.
-- ----------------------------------------------------------------------------
create table if not exists public.events (
  id           uuid primary key default gen_random_uuid(),
  title        text not null,
  description  text,
  location     text,
  starts_at    timestamptz not null,
  ends_at      timestamptz,
  is_virtual   boolean not null default false,
  created_by   uuid not null references public.members (id) on delete cascade,
  created_at   timestamptz not null default now()
);
create index if not exists events_starts_idx on public.events (starts_at);

-- ----------------------------------------------------------------------------
-- RSVPs — generic over social events now; `subject_type` leaves room for
-- residential_event in Phase 2. One row per member per subject.
-- ----------------------------------------------------------------------------
create table if not exists public.rsvps (
  id            uuid primary key default gen_random_uuid(),
  subject_type  text not null check (subject_type in ('event', 'residential_event')),
  subject_id    uuid not null,
  member_id     uuid not null references public.members (id) on delete cascade,
  status        text not null default 'going' check (status in ('going', 'maybe', 'declined')),
  created_at    timestamptz not null default now(),
  unique (subject_type, subject_id, member_id)
);

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.app_config   enable row level security;
alter table public.key_dates    enable row level security;
alter table public.residentials enable row level security;
alter table public.events       enable row level security;
alter table public.rsvps        enable row level security;

-- app_config: ADMIN-ONLY reads + writes. The LMS ICS URL is a tokenized personal
-- feed, so it must never be exposed to members via the API. The app reads it
-- server-side with the service role; members only ever receive parsed events and
-- the public LMS landing link.
drop policy if exists app_config_select on public.app_config;
drop policy if exists app_config_admin_write on public.app_config;
drop policy if exists app_config_admin_all on public.app_config;
create policy app_config_admin_all on public.app_config
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- key_dates: members read; admins write.
drop policy if exists key_dates_select on public.key_dates;
create policy key_dates_select on public.key_dates
  for select to authenticated using (public.is_member());
drop policy if exists key_dates_admin_write on public.key_dates;
create policy key_dates_admin_write on public.key_dates
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- residentials: members read; admins write.
drop policy if exists residentials_select on public.residentials;
create policy residentials_select on public.residentials
  for select to authenticated using (public.is_member());
drop policy if exists residentials_admin_write on public.residentials;
create policy residentials_admin_write on public.residentials
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- events: members read all; any member creates (as themselves); creator or admin edits/deletes.
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to authenticated using (public.is_member());
drop policy if exists events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists events_update on public.events;
create policy events_update on public.events
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());
drop policy if exists events_delete on public.events;
create policy events_delete on public.events
  for delete to authenticated using (created_by = auth.uid() or public.is_admin());

-- rsvps: members read all (for headcounts); each member manages only their own.
drop policy if exists rsvps_select on public.rsvps;
create policy rsvps_select on public.rsvps
  for select to authenticated using (public.is_member());
drop policy if exists rsvps_insert on public.rsvps;
create policy rsvps_insert on public.rsvps
  for insert to authenticated with check (member_id = auth.uid());
drop policy if exists rsvps_update on public.rsvps;
create policy rsvps_update on public.rsvps
  for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
drop policy if exists rsvps_delete on public.rsvps;
create policy rsvps_delete on public.rsvps
  for delete to authenticated using (member_id = auth.uid());
