-- ============================================================================
-- Cohort Hub — detailed voting (Yes / Abstain / No, admin-editable)
-- ============================================================================
-- Each topic carries a set of vote options (default Yes/Abstain/No), editable
-- per topic by admins. A member casts ONE choice per topic (changeable while
-- voting is open). Idempotent.
-- ============================================================================

-- Per-topic option set + the member's chosen option.
alter table public.topics
  add column if not exists vote_options text[] not null default array['Yes', 'Abstain', 'No'];
alter table public.votes
  add column if not exists choice text;
-- Backfill existing upvotes as "Yes", then make choice required.
update public.votes set choice = 'Yes' where choice is null;
alter table public.votes alter column choice set default 'Yes';
alter table public.votes alter column choice set not null;

-- Enforce "voting open" on UPDATE too (changing a choice), not just insert/delete.
drop trigger if exists enforce_voting_open_upd on public.votes;
create trigger enforce_voting_open_upd
  before update on public.votes
  for each row execute function public.enforce_voting_open();

-- Per-(topic, choice) tallies, member-visible aggregate (votes stay private).
create or replace view public.topic_vote_breakdown
with (security_invoker = off) as
  select topic_id, choice, count(*)::int as votes
  from public.votes
  where public.is_member()
  group by topic_id, choice;
revoke all on public.topic_vote_breakdown from anon;
grant select on public.topic_vote_breakdown to authenticated;

-- topics_feed now exposes vote_options (drop+create — later migrations reshape).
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
    t.meeting_id,
    t.voting_open,
    t.vote_options,
    t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id)    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id) as comment_count
  from public.topics t
  where public.is_member();
revoke all on public.topics_feed from anon;
grant select on public.topics_feed to authenticated;
