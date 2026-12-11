-- ============================================================================
-- Cohort Hub — multi-cohort, phase 2 of 4: access rules (RLS) by cohort.
-- ============================================================================
-- Needs phase 1 (20261211000001). Idempotent: every policy is dropped and
-- re-created. Checked by tests/rls/cohort-isolation.mjs (npm run test:rls).
--
-- Reading rules:
--   * can_see_cohort(c): signed-in member, and the row is shared with every
--     cohort (null), is the member's own cohort's, or the member is the owner.
--   * can_admin_cohort(c): the owner, or an admin of that cohort. Rows shared
--     with every cohort (null) can be managed by any admin.
--   * can_post_to(c): what a member may create: their own cohort; admins may
--     also post to every cohort; the owner anywhere.
--   * Child rows (RSVPs, stays, comments, group members, survey answers...)
--     are visible only when their parent row is.
-- Unchanged on purpose: Expertise Exchange (program-wide), notifications
-- (private), feedback (every admin reads all of it).
-- app_config and feature_flags become per cohort in phase 3.
-- ============================================================================

create or replace function public.can_post_to(c uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_member()
     and (c = public.my_cohort()
          or public.is_owner()
          or (c is null and public.is_admin()));
$$;

-- Cohort of a parent row, for children whose parent members cannot read
-- directly (topics are admin-only; members read them through views).
create or replace function public.topic_cohort(p uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select cohort_id from public.topics where id = p;
$$;
create or replace function public.survey_cohort(p uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select cohort_id from public.surveys where id = p;
$$;
create or replace function public.subject_cohort(p uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select cohort_id from public.subjects where id = p;
$$;
create or replace function public.class_day_cohort(p uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select s.cohort_id from public.class_days d join public.subjects s on s.id = d.subject_id where d.id = p;
$$;
create or replace function public.member_cohort(p uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select cohort_id from public.members where id = p;
$$;
-- A topic is "visible" when the member can see its cohort; a topic with an
-- unknown id has no cohort and must NOT count as shared with every cohort.
create or replace function public.can_see_topic(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.topics t where t.id = p and public.can_see_cohort(t.cohort_id));
$$;
create or replace function public.can_see_survey(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.surveys s where s.id = p and public.can_see_cohort(s.cohort_id));
$$;

revoke all on function public.can_post_to(uuid), public.topic_cohort(uuid), public.survey_cohort(uuid),
  public.subject_cohort(uuid), public.class_day_cohort(uuid), public.member_cohort(uuid),
  public.can_see_topic(uuid), public.can_see_survey(uuid) from public, anon;
grant execute on function public.can_post_to(uuid), public.topic_cohort(uuid), public.survey_cohort(uuid),
  public.subject_cohort(uuid), public.class_day_cohort(uuid), public.member_cohort(uuid),
  public.can_see_topic(uuid), public.can_see_survey(uuid) to authenticated;

-- Surveys accept answers only from members who can see them.
create or replace function public.survey_accepting(p_survey uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.surveys s
    where s.id = p_survey
      and s.status = 'open'
      and s.closes_at is not null
      and s.closes_at > now()
      and public.can_see_cohort(s.cohort_id)
  );
$$;

-- ---------------------------------------------------------------------------
-- members & allowlist: admins manage their own cohort; the owner all.
-- ---------------------------------------------------------------------------
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated using (id = auth.uid() or public.can_admin_cohort(cohort_id));
drop policy if exists members_update on public.members;
create policy members_update on public.members
  for update to authenticated
  using (id = auth.uid() or public.can_admin_cohort(cohort_id))
  with check (id = auth.uid() or public.can_admin_cohort(cohort_id));
drop policy if exists members_delete on public.members;
create policy members_delete on public.members
  for delete to authenticated using (public.can_admin_cohort(cohort_id));

-- Hub owner(s), for every cohort's admins to see on their Admin page.
-- A function, not a members policy, so the owner never joins another cohort's
-- head counts, pickers or lists.
create or replace function public.hub_owners()
returns table (name text, email text)
language sql stable security definer set search_path = public as $$
  select m.name, m.email::text from public.members m
  where m.is_owner and m.archived_at is null and public.is_admin();
$$;
revoke all on function public.hub_owners() from public, anon;
grant execute on function public.hub_owners() to authenticated;

drop policy if exists allowlist_admin_all on public.allowlist;
create policy allowlist_admin_all on public.allowlist
  for all to authenticated
  using (public.can_admin_cohort(cohort_id))
  with check (public.can_admin_cohort(cohort_id));

-- ---------------------------------------------------------------------------
-- Cohort calendar & structure: read by the cohort, written by its admins.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['key_dates', 'residentials', 'cycles', 'subjects', 'admin_meetings', 'timeslot_polls'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.can_see_cohort(cohort_id))', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (public.can_admin_cohort(cohort_id)) with check (public.can_admin_cohort(cohort_id))', t || '_admin_write', t);
  end loop;
end $$;

drop policy if exists class_days_admin_all on public.class_days;
create policy class_days_admin_all on public.class_days
  for all to authenticated
  using (public.can_admin_cohort(public.subject_cohort(subject_id)))
  with check (public.can_admin_cohort(public.subject_cohort(subject_id)));

-- ---------------------------------------------------------------------------
-- Working groups
-- ---------------------------------------------------------------------------
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select to authenticated using (public.can_see_cohort(cohort_id));
drop policy if exists groups_admin_insert on public.groups;
create policy groups_admin_insert on public.groups
  for insert to authenticated with check (public.can_admin_cohort(cohort_id));
drop policy if exists groups_admin_delete on public.groups;
create policy groups_admin_delete on public.groups
  for delete to authenticated using (public.can_admin_cohort(cohort_id));
drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups
  for update to authenticated
  using (
    public.can_admin_cohort(cohort_id)
    or exists (select 1 from public.group_members gm where gm.group_id = groups.id and gm.member_id = auth.uid())
  )
  with check (
    public.can_admin_cohort(cohort_id)
    or exists (select 1 from public.group_members gm where gm.group_id = groups.id and gm.member_id = auth.uid())
  );

do $$
declare t text;
begin
  foreach t in array array['group_members', 'group_subjects'] loop
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using (exists (select 1 from public.groups g where g.id = group_id))', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format('create policy %I on public.%I for all to authenticated using (exists (select 1 from public.groups g where g.id = group_id and public.can_admin_cohort(g.cohort_id))) with check (exists (select 1 from public.groups g where g.id = group_id and public.can_admin_cohort(g.cohort_id)))', t || '_admin_write', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Events & RSVPs (an event may be one cohort's or every cohort's)
-- ---------------------------------------------------------------------------
drop policy if exists events_select on public.events;
create policy events_select on public.events
  for select to authenticated using (public.can_see_cohort(cohort_id));
drop policy if exists events_insert on public.events;
create policy events_insert on public.events
  for insert to authenticated with check (created_by = auth.uid() and public.can_post_to(cohort_id));
drop policy if exists events_update on public.events;
create policy events_update on public.events
  for update to authenticated
  using (created_by = auth.uid() or public.can_admin_cohort(cohort_id))
  with check ((created_by = auth.uid() and public.can_post_to(cohort_id)) or public.can_admin_cohort(cohort_id));
drop policy if exists events_delete on public.events;
create policy events_delete on public.events
  for delete to authenticated using (created_by = auth.uid() or public.can_admin_cohort(cohort_id));

-- RSVPs point at an event or a residential event (subject_type, subject_id).
create or replace function public.can_see_rsvp_subject(p_type text, p_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case p_type
    when 'event' then exists (
      select 1 from public.events e where e.id = p_id and public.can_see_cohort(e.cohort_id))
    when 'residential_event' then exists (
      select 1 from public.residential_events re join public.residentials r on r.id = re.residential_id
      where re.id = p_id and public.can_see_cohort(r.cohort_id))
    else false
  end;
$$;
revoke all on function public.can_see_rsvp_subject(text, uuid) from public, anon;
grant execute on function public.can_see_rsvp_subject(text, uuid) to authenticated;

drop policy if exists rsvps_select on public.rsvps;
create policy rsvps_select on public.rsvps
  for select to authenticated using (public.can_see_rsvp_subject(subject_type, subject_id));
drop policy if exists rsvps_insert on public.rsvps;
create policy rsvps_insert on public.rsvps
  for insert to authenticated
  with check (member_id = auth.uid() and public.can_see_rsvp_subject(subject_type, subject_id));

-- ---------------------------------------------------------------------------
-- Residential stays & residential events: within the residential's cohort.
-- ---------------------------------------------------------------------------
drop policy if exists stays_select on public.stays;
create policy stays_select on public.stays
  for select to authenticated using (exists (select 1 from public.residentials r where r.id = residential_id));
drop policy if exists stays_insert on public.stays;
create policy stays_insert on public.stays
  for insert to authenticated
  with check (member_id = auth.uid() and exists (
    select 1 from public.residentials r where r.id = residential_id and (r.cohort_id is null or r.cohort_id = public.my_cohort())));
drop policy if exists stays_update on public.stays;
create policy stays_update on public.stays
  for update to authenticated
  using (member_id = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)))
  with check (member_id = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)));
drop policy if exists stays_delete on public.stays;
create policy stays_delete on public.stays
  for delete to authenticated
  using (member_id = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)));

drop policy if exists residential_events_select on public.residential_events;
create policy residential_events_select on public.residential_events
  for select to authenticated using (exists (select 1 from public.residentials r where r.id = residential_id));
drop policy if exists residential_events_insert on public.residential_events;
create policy residential_events_insert on public.residential_events
  for insert to authenticated
  with check (created_by = auth.uid() and exists (
    select 1 from public.residentials r where r.id = residential_id and (r.cohort_id is null or r.cohort_id = public.my_cohort())));
drop policy if exists residential_events_update on public.residential_events;
create policy residential_events_update on public.residential_events
  for update to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)))
  with check (created_by = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)));
drop policy if exists residential_events_delete on public.residential_events;
create policy residential_events_delete on public.residential_events
  for delete to authenticated
  using (created_by = auth.uid() or exists (select 1 from public.residentials r where r.id = residential_id and public.can_admin_cohort(r.cohort_id)));

-- ---------------------------------------------------------------------------
-- Topics, votes, comments (members read topics through the feed views)
-- ---------------------------------------------------------------------------
drop policy if exists topics_admin_select on public.topics;
create policy topics_admin_select on public.topics
  for select to authenticated using (public.can_admin_cohort(cohort_id));
drop policy if exists topics_member_insert on public.topics;
create policy topics_member_insert on public.topics
  for insert to authenticated with check (created_by = auth.uid() and public.can_post_to(cohort_id));
drop policy if exists topics_admin_update on public.topics;
create policy topics_admin_update on public.topics
  for update to authenticated using (public.can_admin_cohort(cohort_id)) with check (public.can_admin_cohort(cohort_id));
drop policy if exists topics_admin_delete on public.topics;
create policy topics_admin_delete on public.topics
  for delete to authenticated using (public.can_admin_cohort(cohort_id));

drop policy if exists votes_select on public.votes;
create policy votes_select on public.votes
  for select to authenticated
  using (member_id = auth.uid() or public.can_admin_cohort(public.topic_cohort(topic_id)));
drop policy if exists votes_insert on public.votes;
create policy votes_insert on public.votes
  for insert to authenticated
  with check (member_id = auth.uid() and public.can_see_topic(topic_id));

drop policy if exists comments_admin_select on public.comments;
create policy comments_admin_select on public.comments
  for select to authenticated using (public.can_admin_cohort(public.topic_cohort(topic_id)));
drop policy if exists comments_member_insert on public.comments;
create policy comments_member_insert on public.comments
  for insert to authenticated
  with check (member_id = auth.uid() and public.can_see_topic(topic_id));
drop policy if exists comments_delete on public.comments;
create policy comments_delete on public.comments
  for delete to authenticated
  using (member_id = auth.uid() or public.can_admin_cohort(public.topic_cohort(topic_id)));

-- Feed views: same columns as before plus cohort_id at the end; rows limited
-- to what the member can see.
create or replace view public.topics_feed
with (security_invoker = off) as
  select
    t.id, t.title, t.description, t.category, t.status, t.outcome, t.meeting_id,
    t.voting_open, t.vote_options, t.created_at,
    (select count(*) from public.votes v where v.topic_id = t.id)    as vote_count,
    (select count(*) from public.comments c where c.topic_id = t.id) as comment_count,
    t.cohort_id
  from public.topics t
  where public.can_see_cohort(t.cohort_id);

create or replace view public.comments_feed
with (security_invoker = off) as
  select c.id, c.topic_id, c.body, c.created_at
  from public.comments c
  where public.can_see_topic(c.topic_id);

create or replace view public.topic_vote_counts
with (security_invoker = off) as
  select topic_id, count(*)::int as votes
  from public.votes
  where public.can_see_topic(topic_id)
  group by topic_id;

create or replace view public.topic_vote_breakdown
with (security_invoker = off) as
  select topic_id, choice, count(*)::int as votes
  from public.votes
  where public.can_see_topic(topic_id)
  group by topic_id, choice;

-- ---------------------------------------------------------------------------
-- Announcements (one cohort or every cohort) & their comments
-- ---------------------------------------------------------------------------
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select to authenticated using (public.can_see_cohort(cohort_id));
drop policy if exists announcements_admin_write on public.announcements;
create policy announcements_admin_write on public.announcements
  for all to authenticated using (public.can_admin_cohort(cohort_id)) with check (public.can_admin_cohort(cohort_id));

drop policy if exists announcement_comments_select on public.announcement_comments;
create policy announcement_comments_select on public.announcement_comments
  for select to authenticated using (exists (select 1 from public.announcements a where a.id = announcement_id));
drop policy if exists announcement_comments_insert on public.announcement_comments;
create policy announcement_comments_insert on public.announcement_comments
  for insert to authenticated
  with check (
    public.is_member() and member_id = auth.uid()
    and exists (select 1 from public.announcements a where a.id = announcement_id and a.comments_locked = false)
  );
drop policy if exists announcement_comments_update on public.announcement_comments;
create policy announcement_comments_update on public.announcement_comments
  for update to authenticated
  using (member_id = auth.uid() or exists (select 1 from public.announcements a where a.id = announcement_id and public.can_admin_cohort(a.cohort_id)))
  with check (member_id = auth.uid() or exists (select 1 from public.announcements a where a.id = announcement_id and public.can_admin_cohort(a.cohort_id)));
drop policy if exists announcement_comments_delete on public.announcement_comments;
create policy announcement_comments_delete on public.announcement_comments
  for delete to authenticated
  using (member_id = auth.uid() or exists (select 1 from public.announcements a where a.id = announcement_id and public.can_admin_cohort(a.cohort_id)));

-- ---------------------------------------------------------------------------
-- Resources (one cohort or every cohort). Files go through server code.
-- ---------------------------------------------------------------------------
drop policy if exists resources_select on public.resources;
create policy resources_select on public.resources
  for select to authenticated using (public.can_see_cohort(cohort_id));
drop policy if exists resources_insert on public.resources;
create policy resources_insert on public.resources
  for insert to authenticated with check (uploaded_by = auth.uid() and public.can_post_to(cohort_id));
drop policy if exists resources_delete on public.resources;
create policy resources_delete on public.resources
  for delete to authenticated using (uploaded_by = auth.uid() or public.can_admin_cohort(cohort_id));

-- ---------------------------------------------------------------------------
-- Sections & class switches (follow the subject's cohort)
-- ---------------------------------------------------------------------------
drop policy if exists member_sections_select on public.member_sections;
create policy member_sections_select on public.member_sections
  for select to authenticated
  using (member_id = auth.uid() or public.can_admin_cohort(public.subject_cohort(subject_id)));
drop policy if exists member_sections_admin_write on public.member_sections;
create policy member_sections_admin_write on public.member_sections
  for all to authenticated
  using (public.can_admin_cohort(public.subject_cohort(subject_id)))
  with check (public.can_admin_cohort(public.subject_cohort(subject_id)));

drop policy if exists switch_requests_select on public.switch_requests;
create policy switch_requests_select on public.switch_requests
  for select to authenticated
  using (member_id = auth.uid() or public.can_admin_cohort(public.class_day_cohort(class_day_id)));
drop policy if exists switch_requests_insert on public.switch_requests;
create policy switch_requests_insert on public.switch_requests
  for insert to authenticated
  with check (member_id = auth.uid() and public.class_day_cohort(class_day_id) = public.my_cohort());
drop policy if exists switch_requests_update on public.switch_requests;
create policy switch_requests_update on public.switch_requests
  for update to authenticated
  using (member_id = auth.uid() or public.can_admin_cohort(public.class_day_cohort(class_day_id)))
  with check (member_id = auth.uid() or public.can_admin_cohort(public.class_day_cohort(class_day_id)));
drop policy if exists switch_requests_admin_delete on public.switch_requests;
create policy switch_requests_admin_delete on public.switch_requests
  for delete to authenticated using (public.can_admin_cohort(public.class_day_cohort(class_day_id)));

-- ---------------------------------------------------------------------------
-- Class-time polls
-- ---------------------------------------------------------------------------
drop policy if exists timeslot_responses_select on public.timeslot_responses;
create policy timeslot_responses_select on public.timeslot_responses
  for select to authenticated
  using (member_id = auth.uid() or exists (select 1 from public.timeslot_polls p where p.id = poll_id and public.can_admin_cohort(p.cohort_id)));
drop policy if exists timeslot_responses_insert on public.timeslot_responses;
create policy timeslot_responses_insert on public.timeslot_responses
  for insert to authenticated
  with check (member_id = auth.uid() and exists (select 1 from public.timeslot_polls p where p.id = poll_id));

-- ---------------------------------------------------------------------------
-- Surveys (one cohort or every cohort)
-- ---------------------------------------------------------------------------
drop policy if exists surveys_select on public.surveys;
create policy surveys_select on public.surveys
  for select to authenticated
  using (public.can_admin_cohort(cohort_id) or (public.can_see_cohort(cohort_id) and status <> 'draft'));
drop policy if exists surveys_admin_write on public.surveys;
create policy surveys_admin_write on public.surveys
  for all to authenticated using (public.can_admin_cohort(cohort_id)) with check (public.can_admin_cohort(cohort_id));

drop policy if exists survey_questions_select on public.survey_questions;
create policy survey_questions_select on public.survey_questions
  for select to authenticated using (exists (select 1 from public.surveys s where s.id = survey_id));
drop policy if exists survey_questions_admin_write on public.survey_questions;
create policy survey_questions_admin_write on public.survey_questions
  for all to authenticated
  using (public.can_admin_cohort(public.survey_cohort(survey_id)) and public.can_see_survey(survey_id))
  with check (public.can_admin_cohort(public.survey_cohort(survey_id)) and public.can_see_survey(survey_id));

drop policy if exists survey_options_select on public.survey_options;
create policy survey_options_select on public.survey_options
  for select to authenticated
  using (exists (select 1 from public.survey_questions q where q.id = question_id));
drop policy if exists survey_options_admin_write on public.survey_options;
create policy survey_options_admin_write on public.survey_options
  for all to authenticated
  using (exists (select 1 from public.survey_questions q join public.surveys s on s.id = q.survey_id
                 where q.id = question_id and public.can_admin_cohort(s.cohort_id)))
  with check (exists (select 1 from public.survey_questions q join public.surveys s on s.id = q.survey_id
                 where q.id = question_id and public.can_admin_cohort(s.cohort_id)));

drop policy if exists survey_responses_select on public.survey_responses;
create policy survey_responses_select on public.survey_responses
  for select to authenticated
  using (member_id = auth.uid() or (public.can_see_survey(survey_id) and public.can_admin_cohort(public.survey_cohort(survey_id))));
drop policy if exists survey_answers_select on public.survey_answers;
create policy survey_answers_select on public.survey_answers
  for select to authenticated
  using (member_id = auth.uid() or (public.can_see_survey(survey_id) and public.can_admin_cohort(public.survey_cohort(survey_id))));

-- ---------------------------------------------------------------------------
-- Member names, sections and WhatsApp across cohorts: names are visible
-- program-wide; a WhatsApp number shows to the member's
-- own cohort, to every cohort ('all'), or to the cohorts they chose.
-- Profiles (timezone, working hours) stay within the cohort.
-- ---------------------------------------------------------------------------
create or replace view public.cohort_members
with (security_invoker = off) as
  select m.id, m.name,
    case
      when m.whatsapp is null then null
      when m.cohort_id = public.my_cohort() or public.is_owner() then m.whatsapp
      when m.whatsapp_scope = 'all' then m.whatsapp
      when m.whatsapp_scope = 'chosen' and public.my_cohort() = any (m.whatsapp_cohorts) then m.whatsapp
      else null
    end as whatsapp,
    m.cohort_id
  from public.members m
  where m.archived_at is null
    and public.is_member();

create or replace view public.cohort_member_profiles
with (security_invoker = off) as
  select m.id, m.name, m.timezone, m.home_city, m.work_start, m.work_end
  from public.members m
  where m.archived_at is null
    and public.is_member()
    and (m.cohort_id = public.my_cohort() or public.is_owner());

-- ---------------------------------------------------------------------------
-- Member-facing class days (no meeting links): only the member's own cohort's
-- classes, like the class_days table itself.
-- ---------------------------------------------------------------------------
create or replace view public.class_days_member
with (security_invoker = off) as
  select id, subject_id, date, earlier_cap, later_cap
  from public.class_days
  where public.is_member()
    and public.can_see_cohort(public.subject_cohort(subject_id));
