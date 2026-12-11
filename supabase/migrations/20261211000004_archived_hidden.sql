-- ============================================================================
-- Cohort Hub — multi-cohort, phase 4 of 4: archived members' content is
-- hidden and they leave every count.
-- ============================================================================
-- Events, stays, trip plans, RSVPs, topics, votes, comments, news, resources
-- and survey answers. Nothing is deleted: un-archiving someone brings it all
-- back. Safe to re-run.

-- True for a live member, or for no one (a creator whose account is gone).
create or replace function public.is_active_member(uid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select uid is null or exists (select 1 from public.members m where m.id = uid and m.archived_at is null);
$$;
revoke all on function public.is_active_member(uuid) from public, anon;
grant execute on function public.is_active_member(uuid) to authenticated;

-- A restrictive policy narrows every existing read rule without rewriting it.
do $$
declare r record;
begin
  for r in select * from (values
    ('events', 'created_by'), ('residential_events', 'created_by'), ('topics', 'created_by'),
    ('announcements', 'posted_by'), ('resources', 'uploaded_by'),
    ('stays', 'member_id'), ('rsvps', 'member_id'), ('votes', 'member_id'),
    ('comments', 'member_id'), ('announcement_comments', 'member_id'),
    ('survey_responses', 'member_id'), ('survey_answers', 'member_id')
  ) as t(tbl, col) loop
    execute format('drop policy if exists %I on public.%I', r.tbl || '_active_only', r.tbl);
    execute format('create policy %I on public.%I as restrictive for select to authenticated using (public.is_active_member(%I))',
                   r.tbl || '_active_only', r.tbl, r.col);
  end loop;
end $$;

-- The topic views read the tables directly, so they filter the same way.
create or replace view public.topics_feed
with (security_invoker = off) as
  select
    t.id, t.title, t.description, t.category, t.status, t.outcome, t.meeting_id,
    t.voting_open, t.vote_options, t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id and public.is_active_member(v.member_id))    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id and public.is_active_member(c.member_id)) as comment_count,
    t.cohort_id
  from public.topics t
  where public.can_see_cohort(t.cohort_id) and public.is_active_member(t.created_by);

create or replace view public.comments_feed
with (security_invoker = off) as
  select c.id, c.topic_id, c.body, c.created_at
  from public.comments c
  where public.can_see_topic(c.topic_id) and public.is_active_member(c.member_id);

create or replace view public.topic_vote_counts
with (security_invoker = off) as
  select topic_id, count(*)::int as votes
  from public.votes
  where public.can_see_topic(topic_id) and public.is_active_member(member_id)
  group by topic_id;

create or replace view public.topic_vote_breakdown
with (security_invoker = off) as
  select topic_id, choice, count(*)::int as votes
  from public.votes
  where public.can_see_topic(topic_id) and public.is_active_member(member_id)
  group by topic_id, choice;


-- Closed-survey counts: only surveys the member can see, without archived
-- members' answers (the view reads the tables directly, so it filters too).
create or replace view public.survey_option_counts
with (security_invoker = off) as
  select
    q.survey_id,
    q.id   as question_id,
    o.id   as option_id,
    (select count(*) from public.survey_answers a
       where a.question_id = q.id and o.id = any (a.option_ids)
         and public.is_active_member(a.member_id))::int as votes,
    (select count(*) from public.survey_answers a
       where a.question_id = q.id and coalesce(cardinality(a.option_ids), 0) > 0
         and public.is_active_member(a.member_id))::int as answered,
    (select count(*) from public.survey_responses r
       where r.survey_id = q.survey_id and public.is_active_member(r.member_id))::int as responses
  from public.survey_questions q
  join public.surveys s        on s.id = q.survey_id
  join public.survey_options o on o.question_id = q.id
  where public.is_member()
    and public.can_see_cohort(s.cohort_id)
    and q.kind in ('single_select', 'multi_select')
    and (s.status = 'closed' or (s.status = 'open' and s.closes_at <= now()));
