-- ============================================================================
-- Cohort Hub — multi-cohort, phase 1 of 4: cohorts, each member's cohort, and
-- a cohort on every cohort-owned row.
-- ============================================================================
-- ADDITIVE ONLY: no access rule changes here, so a one-cohort hub behaves
-- exactly as before. If no cohort exists yet, one is created and every
-- existing row is backfilled to it. Idempotent: safe to re-run.
--
-- Design (docs/proposals/MULTI_COHORT.md):
--   * One cohort per member (members.cohort_id). members.role = admin of
--     THEIR cohort. members.is_owner = the hub owner, across all cohorts.
--   * cohort_id on content: set = that cohort only; empty (null) = every
--     cohort (the whole program). Structure tables (subjects, groups, cycles,
--     admin meetings, polls) always belong to one cohort. Key dates and trips
--     may be shared (null), e.g. a week every cohort attends together.
--   * Child rows (RSVPs, stays, votes, comments, survey answers, group
--     members...) follow their parent and get no column of their own.
--   * The Expertise Exchange stays program-wide.
-- Phase 2 rewrites the access rules (RLS) to use these columns. Phase 3 makes
-- app_config and feature_flags per cohort. Phase 4 hides archived members'
-- content.
-- ============================================================================

-- 1. Cohorts ------------------------------------------------------------------
create table if not exists public.cohorts (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique check (code ~ '^[a-z0-9-]+$'),
  name        text not null,
  badge       text not null,
  sort_order  int  not null default 0,
  created_at  timestamptz not null default now()
);

-- The first cohort: every existing row is backfilled to it. Rename it (or add
-- more) as the owner; the demo seed renames it and adds a second one.
insert into public.cohorts (code, name, badge, sort_order)
select 'main', 'Main cohort', 'MAIN', 1
where not exists (select 1 from public.cohorts);

-- The first cohort by sort order (the backfill target and the fallback for
-- rows written without a signed-in member).
create or replace function public.first_cohort()
returns uuid language sql stable security definer set search_path = public as $$
  select id from public.cohorts order by sort_order, created_at limit 1;
$$;

-- 2. Each member's cohort, and the hub owner ----------------------------------
alter table public.members add column if not exists cohort_id uuid references public.cohorts (id);
alter table public.members add column if not exists is_owner  boolean not null default false;
update public.members set cohort_id = public.first_cohort() where cohort_id is null;
alter table public.members alter column cohort_id set default public.first_cohort();
alter table public.members alter column cohort_id set not null;
create index if not exists members_cohort_idx on public.members (cohort_id);

-- Invitations carry the cohort the person will join.
alter table public.allowlist add column if not exists cohort_id uuid references public.cohorts (id);
update public.allowlist set cohort_id = public.first_cohort() where cohort_id is null;
alter table public.allowlist alter column cohort_id set default public.first_cohort();
alter table public.allowlist alter column cohort_id set not null;

-- First login creates the member in the cohort they were invited to.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.members (id, email, role, cohort_id)
  select new.id, new.email, a.role, a.cohort_id
  from public.allowlist a
  where a.email = new.email
    and a.status = 'active'
  on conflict (id) do nothing;
  return new;
end;
$$;

-- 3. Helpers (SECURITY DEFINER: read members without RLS recursion) ------------
create or replace function public.is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.members m
    where m.id = auth.uid() and m.is_owner and m.archived_at is null
  );
$$;

-- The signed-in member's cohort (null when not signed in or archived).
create or replace function public.my_cohort()
returns uuid language sql stable security definer set search_path = public as $$
  select m.cohort_id from public.members m
  where m.id = auth.uid() and m.archived_at is null;
$$;

-- Default cohort for new rows: the author's cohort. Server code that writes
-- with the service key has no signed-in user, so it falls back to the first
-- cohort; the app passes the cohort explicitly where it matters.
create or replace function public.default_cohort()
returns uuid language sql stable security definer set search_path = public as $$
  select coalesce(public.my_cohort(), public.first_cohort());
$$;

-- Can the signed-in member see a row with this cohort? (null = every cohort)
create or replace function public.can_see_cohort(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member()
     and (c is null or c = public.my_cohort() or public.is_owner());
$$;

-- Can the signed-in member administer rows of this cohort? Any cohort admin
-- may post to the whole program, so null counts as theirs.
create or replace function public.can_admin_cohort(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_owner()
      or (public.is_admin() and (c is null or c = public.my_cohort()));
$$;

revoke all on function public.first_cohort(), public.is_owner(), public.my_cohort(), public.default_cohort(),
  public.can_see_cohort(uuid), public.can_admin_cohort(uuid) from public, anon;
grant execute on function public.first_cohort(), public.is_owner(), public.my_cohort(), public.default_cohort(),
  public.can_see_cohort(uuid), public.can_admin_cohort(uuid) to authenticated;

-- Members may not move themselves between cohorts or make themselves owner.
create or replace function public.guard_member_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    new.id          := old.id;
    new.email       := old.email;
    new.role        := old.role;
    new.created_at  := old.created_at;
    new.archived_at := old.archived_at;
  end if;
  -- Only the owner (or the SQL editor, which has no signed-in user) may change
  -- a member's cohort or owner flag.
  if auth.uid() is not null and not public.is_owner() then
    new.cohort_id := old.cohort_id;
    new.is_owner  := old.is_owner;
  end if;
  return new;
end;
$$;

-- 4. cohort_id on cohort-owned tables -------------------------------------------
-- Always one cohort (not null):
do $$
declare t text;
begin
  foreach t in array array[
    'subjects', 'groups', 'cycles',
    'admin_meetings', 'timeslot_polls'
  ] loop
    execute format('alter table public.%I add column if not exists cohort_id uuid references public.cohorts (id)', t);
    execute format('update public.%I set cohort_id = public.first_cohort() where cohort_id is null', t);
    execute format('alter table public.%I alter column cohort_id set default public.default_cohort()', t);
    execute format('alter table public.%I alter column cohort_id set not null', t);
    execute format('create index if not exists %I on public.%I (cohort_id)', t || '_cohort_idx', t);
  end loop;
end $$;

-- One cohort, or null = every cohort.
do $$
declare t text;
begin
  foreach t in array array['announcements', 'events', 'resources', 'surveys', 'topics', 'feedback', 'key_dates', 'residentials'] loop
    execute format('alter table public.%I add column if not exists cohort_id uuid references public.cohorts (id)', t);
    execute format('alter table public.%I alter column cohort_id drop not null', t);
    execute format('alter table public.%I alter column cohort_id set default public.default_cohort()', t);
    execute format('create index if not exists %I on public.%I (cohort_id)', t || '_cohort_idx', t);
  end loop;
end $$;

-- Backfill once: only rows that existed before this migration (a marker in
-- app_config stops a re-run from turning later every-cohort rows into the
-- first cohort's).
do $$
declare t text;
begin
  if not exists (select 1 from public.app_config where key = 'MIGRATION_COHORTS_PHASE1_BACKFILLED') then
    foreach t in array array['announcements', 'events', 'resources', 'surveys', 'topics', 'feedback', 'key_dates', 'residentials'] loop
      execute format('update public.%I set cohort_id = public.first_cohort() where cohort_id is null', t);
    end loop;
    insert into public.app_config (key, value) values ('MIGRATION_COHORTS_PHASE1_BACKFILLED', now()::text);
  end if;
end $$;

-- 5. WhatsApp sharing choice ----------------------------------------------------
-- No number = nothing shared. With a number, the member chooses who sees it:
-- 'own' cohort (default), 'all' cohorts, or 'chosen' cohorts listed below.
alter table public.members add column if not exists whatsapp_scope text not null default 'own';
alter table public.members drop constraint if exists members_whatsapp_scope_check;
alter table public.members add constraint members_whatsapp_scope_check
  check (whatsapp_scope in ('own', 'all', 'chosen'));
alter table public.members add column if not exists whatsapp_cohorts uuid[] not null default '{}';

-- 6. Cohorts are readable by members; only the owner manages them -------------
alter table public.cohorts enable row level security;
drop policy if exists cohorts_select on public.cohorts;
create policy cohorts_select on public.cohorts
  for select to authenticated using (public.is_member());
drop policy if exists cohorts_owner_write on public.cohorts;
create policy cohorts_owner_write on public.cohorts
  for all to authenticated using (public.is_owner()) with check (public.is_owner());
grant select, insert, update, delete on public.cohorts to authenticated;
revoke all on public.cohorts from anon;
