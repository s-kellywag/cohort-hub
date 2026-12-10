-- ============================================================================
-- Cohort Hub — switch to per-topic voting (drop the cycle concept)
-- ============================================================================
-- New model: a topic is votable from the moment it's posted; voting is closed
-- per-topic (an admin toggle, and auto-closed on resolve). One vote per member
-- per topic (no per-cycle cap). The `cycles` table is left in place but unused.
-- Idempotent: re-running preserves existing votes.
-- ============================================================================

-- 1. Per-topic voting switch.
alter table public.topics add column if not exists voting_open boolean not null default true;

-- 2. Drop views that depend on votes' shape (recreated below).
drop view if exists public.topic_vote_counts;
drop view if exists public.topics_feed;

-- 3. Remove the old per-cycle cap triggers/functions.
drop trigger if exists enforce_vote_cap_trigger on public.votes;
drop trigger if exists enforce_vote_delete_trigger on public.votes;
drop function if exists public.enforce_vote_cap();
drop function if exists public.enforce_vote_delete();

-- 4. Collapse votes to one-per-(topic,member): dedupe, drop cycle_id, reset PK.
delete from public.votes a
  using public.votes b
  where a.topic_id = b.topic_id and a.member_id = b.member_id and a.ctid > b.ctid;
alter table public.votes drop constraint if exists votes_pkey;
alter table public.votes drop column if exists cycle_id;
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'votes_pkey' and conrelid = 'public.votes'::regclass
  ) then
    alter table public.votes add constraint votes_pkey primary key (topic_id, member_id);
  end if;
end $$;

-- 5. Enforce "voting open" on this topic at insert/delete (SECURITY DEFINER so it
--    can read topics regardless of the caller's RLS).
create or replace function public.enforce_voting_open()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_open boolean;
  v_topic uuid;
begin
  v_topic := coalesce(new.topic_id, old.topic_id);
  select voting_open into v_open from public.topics where id = v_topic;
  if not coalesce(v_open, false) then
    raise exception 'Voting is closed for this topic';
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists enforce_voting_open_ins on public.votes;
create trigger enforce_voting_open_ins
  before insert on public.votes
  for each row execute function public.enforce_voting_open();
drop trigger if exists enforce_voting_open_del on public.votes;
create trigger enforce_voting_open_del
  before delete on public.votes
  for each row execute function public.enforce_voting_open();

-- 6. Per-topic vote counts (member-visible aggregate; individual votes private).
create view public.topic_vote_counts
with (security_invoker = off) as
  select topic_id, count(*)::int as votes
  from public.votes
  where public.is_member()
  group by topic_id;
revoke all on public.topic_vote_counts from anon;
grant select on public.topic_vote_counts to authenticated;

-- 7. Topic feed (pseudonymous), now exposing voting_open.
create view public.topics_feed
with (security_invoker = off) as
  select
    t.id,
    t.title,
    t.description,
    t.category,
    t.status,
    t.outcome,
    t.meeting_id,
    t.voting_open,
    t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id)    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id) as comment_count
  from public.topics t
  where public.is_member();
revoke all on public.topics_feed from anon;
grant select on public.topics_feed to authenticated;
