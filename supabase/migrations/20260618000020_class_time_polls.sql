-- ============================================================================
-- Cohort Hub — class-time preference polls.
-- ============================================================================
-- A focused, reusable poll: "what time should this 2-hour class run?" Members
-- either confirm the current time is fine or give their availability window (in
-- their local time); admins review which candidate window suits the most people.
-- Behind the /class-time page flag (off by default). Idempotent.
-- ============================================================================

create table if not exists public.timeslot_polls (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  section       text check (section in ('F1', 'F2')),  -- which section it concerns (nullable = all)
  tz            text not null default 'Europe/Paris',
  current_start text not null,            -- 'HH:MM' current class start, in tz
  duration_min  int  not null default 120,
  shift_min     int  not null default 180,  -- max shift either way (±)
  step_min      int  not null default 30,   -- candidate granularity
  is_open       boolean not null default true,
  created_at    timestamptz not null default now(),
  created_by    uuid references public.members (id) on delete set null
);

create table if not exists public.timeslot_responses (
  poll_id     uuid not null references public.timeslot_polls (id) on delete cascade,
  member_id   uuid not null references public.members (id)        on delete cascade,
  current_ok  boolean not null,
  -- Availability window in the member's LOCAL time (null when they only confirmed
  -- the current time). avail_tz snapshots their timezone at response time.
  avail_start text,
  avail_end   text,
  avail_tz    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz,
  primary key (poll_id, member_id)
);

alter table public.timeslot_polls     enable row level security;
alter table public.timeslot_responses enable row level security;

-- Polls: members read; admins manage.
drop policy if exists timeslot_polls_select on public.timeslot_polls;
create policy timeslot_polls_select on public.timeslot_polls
  for select to authenticated using (public.is_member());
drop policy if exists timeslot_polls_admin_write on public.timeslot_polls;
create policy timeslot_polls_admin_write on public.timeslot_polls
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- Responses: a member reads/writes their own; admins read all (for aggregation).
drop policy if exists timeslot_responses_select on public.timeslot_responses;
create policy timeslot_responses_select on public.timeslot_responses
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists timeslot_responses_insert on public.timeslot_responses;
create policy timeslot_responses_insert on public.timeslot_responses
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists timeslot_responses_update on public.timeslot_responses;
create policy timeslot_responses_update on public.timeslot_responses
  for update to authenticated
  using (member_id = auth.uid()) with check (member_id = auth.uid());

grant select, insert, update, delete on public.timeslot_polls, public.timeslot_responses to authenticated;
grant all privileges on public.timeslot_polls, public.timeslot_responses to service_role;

-- Seed the F1 + F2 reviews (idempotent — only if not already present).
insert into public.timeslot_polls (title, section, current_start, is_open)
select * from (values
  ('F1 class time', 'F1', '09:00', true),
  ('F2 class time', 'F2', '12:30', true)
) as v(title, section, current_start, is_open)
where not exists (select 1 from public.timeslot_polls p where p.section = v.section);

-- Hide the page until it's switched on (admins always see it).
insert into public.feature_flags (key, enabled) values ('/class-time', false)
  on conflict (key) do nothing;
