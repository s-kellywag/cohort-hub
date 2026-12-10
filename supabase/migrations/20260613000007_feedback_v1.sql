-- ============================================================================
-- Cohort Hub — v1 feedback round
--   * per-member LMS feed URL (cohort is split into two groups)
--   * per-member calendar subscribe token (Outlook/Apple ICS sync)
--   * admin meetings + topic→meeting assignment (resolve flow)
-- Idempotent and safe to re-run.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- members: personal LMS feed + a private calendar-subscribe token.
-- ----------------------------------------------------------------------------
alter table public.members add column if not exists lms_ics_url   text;
alter table public.members add column if not exists calendar_token text;

-- Backfill a token for existing members, then make it the default for new ones.
update public.members
  set calendar_token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where calendar_token is null;
alter table public.members
  alter column calendar_token
  set default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
create unique index if not exists members_calendar_token_idx
  on public.members (calendar_token);

-- ----------------------------------------------------------------------------
-- Admin meetings (periodic reps↔admin meetings) and topic assignment.
-- ----------------------------------------------------------------------------
create table if not exists public.admin_meetings (
  id            uuid primary key default gen_random_uuid(),
  title         text not null,
  meeting_date  date,
  notes         text,
  created_at    timestamptz not null default now()
);

alter table public.topics
  add column if not exists meeting_id uuid references public.admin_meetings (id) on delete set null;
create index if not exists topics_meeting_idx on public.topics (meeting_id);

alter table public.admin_meetings enable row level security;
drop policy if exists admin_meetings_select on public.admin_meetings;
create policy admin_meetings_select on public.admin_meetings
  for select to authenticated using (public.is_member());
drop policy if exists admin_meetings_admin_write on public.admin_meetings;
create policy admin_meetings_admin_write on public.admin_meetings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant all on public.admin_meetings to service_role;
grant select, insert, update, delete on public.admin_meetings to authenticated;

-- ----------------------------------------------------------------------------
-- Recreate topics_feed to expose meeting_id (still no author column).
-- ----------------------------------------------------------------------------
drop view if exists public.topics_feed;
create view public.topics_feed
with (security_invoker = off) as
  select
    t.id,
    t.title,
    t.description,
    t.category,
    t.status,
    t.outcome,
    t.cycle_id,
    t.meeting_id,
    t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id)    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id) as comment_count
  from public.topics t
  where public.is_member();

revoke all on public.topics_feed from anon;
grant select on public.topics_feed to authenticated;
