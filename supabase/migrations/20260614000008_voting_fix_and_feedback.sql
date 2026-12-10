-- ============================================================================
-- Cohort Hub — voting fix + feedback
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Voting fix: allow voting on ANY topic during the active cycle (the previous
-- trigger rejected votes unless topic.cycle_id matched the active cycle, which
-- made topics raised before/outside a cycle unvotable). Keep the per-member cap
-- and active-cycle checks. topics.cycle_id stays as informational "raised in".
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
begin
  select votes_per_member, is_active into v_cap, v_active
  from public.cycles where id = new.cycle_id;

  if v_cap is null then
    raise exception 'Unknown voting cycle';
  end if;
  if not coalesce(v_active, false) then
    raise exception 'Voting is closed for this cycle';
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

-- Aggregate vote counts per TOPIC, member-visible (owner-privilege view guarded
-- by is_member; individual votes stay private to each member).
-- NOTE: grouped per-topic, NOT per-cycle. The later per-topic-voting migration
-- drops votes.cycle_id, so selecting it here would break a re-run of the full
-- script once that migration has been applied. drop+create (not OR REPLACE)
-- because a later migration reshapes this view.
drop view if exists public.topic_vote_counts;
create view public.topic_vote_counts
with (security_invoker = off) as
  select topic_id, count(*)::int as votes
  from public.votes
  where public.is_member()
  group by topic_id;

revoke all on public.topic_vote_counts from anon;
grant select on public.topic_vote_counts to authenticated;

-- ----------------------------------------------------------------------------
-- Feedback (in-app feedback items, optional screenshot in private Storage).
-- ----------------------------------------------------------------------------
create table if not exists public.feedback (
  id              uuid primary key default gen_random_uuid(),
  member_id       uuid not null references public.members (id) on delete cascade,
  body            text not null,
  screenshot_path text,
  status          text not null default 'open' check (status in ('open', 'resolved')),
  created_at      timestamptz not null default now()
);
create index if not exists feedback_created_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
drop policy if exists feedback_select on public.feedback;
create policy feedback_select on public.feedback
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists feedback_insert on public.feedback;
create policy feedback_insert on public.feedback
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists feedback_admin_update on public.feedback;
create policy feedback_admin_update on public.feedback
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists feedback_delete on public.feedback;
create policy feedback_delete on public.feedback
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

grant all on public.feedback to service_role;
grant select, insert, update, delete on public.feedback to authenticated;

-- Private Storage bucket for screenshots. Uploads/reads go through the
-- service-role server actions (which bypass storage RLS), so no object policies
-- are needed; keeping the bucket private means no public URLs.
insert into storage.buckets (id, name, public)
values ('feedback', 'feedback', false)
on conflict (id) do nothing;
