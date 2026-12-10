-- ============================================================================
-- Cohort Hub — Phase 3: rep topic nominations, capped voting,
-- pseudonymous comments, lifecycle + outcomes, in-app notifications.
-- ============================================================================
-- PSEUDONYMITY (brief §5.4) is enforced at the DATA LAYER, not just the UI:
--   * Members CANNOT select the base `topics`/`comments` tables (RLS → admin
--     only), so `created_by` / `member_id` are unreachable via the API.
--   * Members read through column-projecting views (`topics_feed`,
--     `comments_feed`) that simply do not contain the author columns.
--   * Only admins (you + 2 reps) can see authorship, for moderation.
-- CAPPED VOTING: a trigger enforces <= votes_per_member per member per active
--   cycle, and that votes only change while the cycle is active.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Voting cycles
-- ----------------------------------------------------------------------------
create table if not exists public.cycles (
  id                uuid primary key default gen_random_uuid(),
  name              text not null,
  votes_per_member  int not null default 5 check (votes_per_member > 0),
  opens_at          timestamptz,
  closes_at         timestamptz,
  is_active         boolean not null default false,
  created_at        timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- Topics (nominations). `created_by` is author identity — NEVER exposed to
-- members (see views + RLS below).
-- ----------------------------------------------------------------------------
create table if not exists public.topics (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  description text,
  category    text,
  status      text not null default 'Raised'
              check (status in ('Raised', 'Under discussion', 'Taken to admin', 'Resolved')),
  outcome     text,                       -- rep-written resolution, readable by all
  cycle_id    uuid references public.cycles (id) on delete set null,
  created_by  uuid not null references public.members (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create index if not exists topics_cycle_idx on public.topics (cycle_id);

-- ----------------------------------------------------------------------------
-- Votes. One row per member per topic per cycle.
-- ----------------------------------------------------------------------------
create table if not exists public.votes (
  topic_id   uuid not null references public.topics (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  cycle_id   uuid not null references public.cycles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (topic_id, member_id, cycle_id)
);
create index if not exists votes_topic_idx on public.votes (topic_id);
-- cycle_id is dropped by the later per-topic-voting migration; guard so a re-run
-- of the full script doesn't try to (re)create an index on a column that's gone.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'votes' and column_name = 'cycle_id'
  ) then
    create index if not exists votes_member_cycle_idx on public.votes (member_id, cycle_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- Comments. `member_id` pseudonymous to members (visible only to admins).
-- ----------------------------------------------------------------------------
create table if not exists public.comments (
  id         uuid primary key default gen_random_uuid(),
  topic_id   uuid not null references public.topics (id) on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  body       text not null,
  created_at timestamptz not null default now()
);
create index if not exists comments_topic_idx on public.comments (topic_id);

-- ----------------------------------------------------------------------------
-- In-app notifications (per recipient).
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id          uuid primary key default gen_random_uuid(),
  member_id   uuid not null references public.members (id) on delete cascade,
  type        text not null,
  body        text not null,
  link        text,
  read_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index if not exists notifications_member_idx
  on public.notifications (member_id, read_at);

-- ----------------------------------------------------------------------------
-- Capped voting enforcement
-- ----------------------------------------------------------------------------
create or replace function public.enforce_vote_cap()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cap int;
  v_active boolean;
  v_used int;
  v_topic_cycle uuid;
begin
  select votes_per_member, is_active into v_cap, v_active
  from public.cycles where id = new.cycle_id;

  if v_cap is null then
    raise exception 'Unknown voting cycle';
  end if;
  if not coalesce(v_active, false) then
    raise exception 'Voting is closed for this cycle';
  end if;

  -- The vote's cycle must match the topic's cycle.
  select cycle_id into v_topic_cycle from public.topics where id = new.topic_id;
  if v_topic_cycle is distinct from new.cycle_id then
    raise exception 'Topic is not in the active cycle';
  end if;

  select count(*) into v_used
  from public.votes
  where member_id = new.member_id and cycle_id = new.cycle_id;

  if v_used >= v_cap then
    raise exception 'Vote limit reached for this cycle (max %)', v_cap;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_vote_cap_trigger on public.votes;
create trigger enforce_vote_cap_trigger
  before insert on public.votes
  for each row execute function public.enforce_vote_cap();

-- Votes may only be withdrawn while the cycle is still active.
create or replace function public.enforce_vote_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active boolean;
begin
  select is_active into v_active from public.cycles where id = old.cycle_id;
  if not coalesce(v_active, false) then
    raise exception 'Voting is closed; votes can no longer change';
  end if;
  return old;
end;
$$;

drop trigger if exists enforce_vote_delete_trigger on public.votes;
create trigger enforce_vote_delete_trigger
  before delete on public.votes
  for each row execute function public.enforce_vote_delete();

-- ----------------------------------------------------------------------------
-- Pseudonymous read views (no author columns), member-guarded.
-- ----------------------------------------------------------------------------
-- drop+create (not OR REPLACE): later migrations reshape this view, so a re-run
-- of the full script must be able to redefine its columns.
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
    t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id)    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id) as comment_count
  from public.topics t
  where public.is_member();

create or replace view public.comments_feed
with (security_invoker = off) as
  select c.id, c.topic_id, c.body, c.created_at
  from public.comments c
  where public.is_member();

revoke all on public.topics_feed   from anon;
revoke all on public.comments_feed from anon;
grant select on public.topics_feed   to authenticated;
grant select on public.comments_feed to authenticated;

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.cycles        enable row level security;
alter table public.topics        enable row level security;
alter table public.votes         enable row level security;
alter table public.comments      enable row level security;
alter table public.notifications enable row level security;

-- cycles: members read; admins manage.
drop policy if exists cycles_select on public.cycles;
create policy cycles_select on public.cycles
  for select to authenticated using (public.is_member());
drop policy if exists cycles_admin_write on public.cycles;
create policy cycles_admin_write on public.cycles
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- topics: BASE table select is ADMIN-ONLY (members use topics_feed, which omits
-- created_by). Members may insert their own nomination; admins manage lifecycle.
drop policy if exists topics_admin_select on public.topics;
create policy topics_admin_select on public.topics
  for select to authenticated using (public.is_admin());
drop policy if exists topics_member_insert on public.topics;
create policy topics_member_insert on public.topics
  for insert to authenticated with check (public.is_member() and created_by = auth.uid());
drop policy if exists topics_admin_update on public.topics;
create policy topics_admin_update on public.topics
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists topics_admin_delete on public.topics;
create policy topics_admin_delete on public.topics
  for delete to authenticated using (public.is_admin());

-- votes: a member sees only their OWN votes (admins see all). Aggregate counts
-- are exposed via topics_feed, not by reading others' vote rows.
drop policy if exists votes_select on public.votes;
create policy votes_select on public.votes
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists votes_insert on public.votes;
create policy votes_insert on public.votes
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists votes_delete on public.votes;
create policy votes_delete on public.votes
  for delete to authenticated using (member_id = auth.uid());

-- comments: BASE select ADMIN-ONLY (members use comments_feed, no member_id).
-- Members add their own; author or admin may delete.
drop policy if exists comments_admin_select on public.comments;
create policy comments_admin_select on public.comments
  for select to authenticated using (public.is_admin());
drop policy if exists comments_member_insert on public.comments;
create policy comments_member_insert on public.comments
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

-- notifications: recipients read + mark-read only their own. Creation happens
-- server-side via the service role (system), so no member insert policy.
drop policy if exists notifications_select on public.notifications;
create policy notifications_select on public.notifications
  for select to authenticated using (member_id = auth.uid());
drop policy if exists notifications_update on public.notifications;
create policy notifications_update on public.notifications
  for update to authenticated using (member_id = auth.uid()) with check (member_id = auth.uid());
drop policy if exists notifications_delete on public.notifications;
create policy notifications_delete on public.notifications
  for delete to authenticated using (member_id = auth.uid());
