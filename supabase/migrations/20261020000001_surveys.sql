-- ============================================================================
-- Cohort Hub — one-time surveys.
-- ============================================================================
-- Admins build a survey (questions, options, closing date), open it, and
-- review results. Every member answers once per survey and can change their
-- answers until it closes. After it closes, members see counts for the
-- multiple-choice questions only.
--
-- PRIVACY is enforced at the DATA LAYER:
--   * A member reads and writes only their OWN response/answer rows.
--   * Writes are accepted only while the survey is open: RLS policy AND a
--     trigger (as enforce_voting_open does for topics), so a stale form or a
--     direct API call after closes_at is refused.
--   * Members read results only through `survey_option_counts`, a
--     security_invoker = off view guarded by is_member() and "closed". It
--     exposes counts for select questions only — never member_id or text.
--   * Drafts are admin-only.
--   * There is NO delete policy on responses/answers. "Clear responses" runs
--     with the service role behind requireAdmin() (handover §8).
--   * Question structure locks at the first response (trigger): after that only
--     wording (prompt, help, group label, option labels) can change.
--
-- Behind the /surveys page flag (seeded OFF). Idempotent.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------
create table if not exists public.surveys (
  id           uuid primary key default gen_random_uuid(),
  title        text not null check (length(btrim(title)) between 1 and 200),
  intro        text check (intro is null or length(intro) <= 4000),
  status       text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  opens_at     timestamptz,
  closes_at    timestamptz,
  -- When the "new survey" notification went out (null = not sent yet, e.g. the
  -- survey was opened while the /surveys page was still hidden from members).
  notified_at  timestamptz,
  created_by   uuid references public.members (id) on delete set null,
  created_at   timestamptz not null default now(),
  -- A survey can't leave draft without a closing time.
  constraint surveys_closes_at_when_live check (status = 'draft' or closes_at is not null)
);

create table if not exists public.survey_questions (
  id                       uuid primary key default gen_random_uuid(),
  survey_id                uuid not null references public.surveys (id) on delete cascade,
  position                 int  not null default 0,
  group_label              text check (group_label is null or length(group_label) <= 200),
  kind                     text not null check (kind in ('text', 'open_text', 'single_select', 'multi_select')),
  prompt                   text not null check (length(btrim(prompt)) between 1 and 4000),
  help                     text check (help is null or length(help) <= 1000),
  required                 boolean not null default false,
  -- show-if: "show only if question X's answer includes any of options [..]"
  show_if_question_id      uuid references public.survey_questions (id) on delete set null,
  show_if_option_ids       uuid[],
  -- required-if: same shape; makes a visible question required (spec §7 Q4)
  required_if_question_id  uuid references public.survey_questions (id) on delete set null,
  required_if_option_ids   uuid[],
  created_at               timestamptz not null default now()
);
create index if not exists survey_questions_survey_idx
  on public.survey_questions (survey_id, position);

create table if not exists public.survey_options (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.survey_questions (id) on delete cascade,
  position     int  not null default 0,
  label        text not null check (length(btrim(label)) between 1 and 500),
  exclusive    boolean not null default false
);
create index if not exists survey_options_question_idx
  on public.survey_options (question_id, position);

create table if not exists public.survey_responses (
  survey_id     uuid not null references public.surveys (id) on delete cascade,
  member_id     uuid not null references public.members (id) on delete cascade,
  submitted_at  timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  primary key (survey_id, member_id)
);

create table if not exists public.survey_answers (
  survey_id    uuid not null,
  member_id    uuid not null,
  question_id  uuid not null references public.survey_questions (id) on delete cascade,
  option_ids   uuid[],
  text_value   text check (text_value is null or length(text_value) <= 4000),
  primary key (survey_id, member_id, question_id),
  -- An answer always belongs to a response; clearing responses clears answers.
  foreign key (survey_id, member_id)
    references public.survey_responses (survey_id, member_id) on delete cascade
);
create index if not exists survey_answers_question_idx
  on public.survey_answers (question_id);

-- ----------------------------------------------------------------------------
-- Helpers
-- ----------------------------------------------------------------------------

-- Is this survey accepting responses right now? Open and before closes_at.
-- SECURITY DEFINER so policies/triggers can read the survey regardless of the
-- caller's own visibility.
create or replace function public.survey_accepting(p_survey uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.surveys s
    where s.id = p_survey
      and s.status = 'open'
      and s.closes_at is not null
      and s.closes_at > now()
  );
$$;

-- Does this survey have at least one response? (Structure lock.)
create or replace function public.survey_has_responses(p_survey uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.survey_responses r where r.survey_id = p_survey);
$$;

-- Internal helpers: survey_has_responses is only used by triggers; members
-- need survey_accepting because RLS policies call it as them.
revoke execute on function public.survey_has_responses(uuid) from public, anon, authenticated;
revoke execute on function public.survey_accepting(uuid) from public, anon;
grant execute on function public.survey_accepting(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Triggers
-- ----------------------------------------------------------------------------

-- Closing is enforced in the database: no response/answer insert or update
-- unless the survey is open and before closes_at. (DELETE is not covered: only
-- the service role can delete, for an admin "Clear responses".)
create or replace function public.enforce_survey_open()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.survey_accepting(new.survey_id) then
    raise exception 'This survey is not open for responses';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_survey_open_responses on public.survey_responses;
create trigger enforce_survey_open_responses
  before insert or update on public.survey_responses
  for each row execute function public.enforce_survey_open();
drop trigger if exists enforce_survey_open_answers on public.survey_answers;
create trigger enforce_survey_open_answers
  before insert or update on public.survey_answers
  for each row execute function public.enforce_survey_open();

-- Answer shape: the question belongs to this survey, display blocks take no
-- answer, select answers use only this question's options (one for
-- single_select; an exclusive option stands alone), text only for open_text.
create or replace function public.validate_survey_answer()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_kind   text;
  v_survey uuid;
  v_n      int;
begin
  select kind, survey_id into v_kind, v_survey
  from public.survey_questions where id = new.question_id;

  if v_survey is distinct from new.survey_id then
    raise exception 'Question does not belong to this survey';
  end if;
  if v_kind = 'text' then
    raise exception 'Display blocks take no answer';
  end if;

  if v_kind = 'open_text' then
    if coalesce(cardinality(new.option_ids), 0) > 0 then
      raise exception 'Open-text questions take no options';
    end if;
    return new;
  end if;

  -- single_select / multi_select
  if new.text_value is not null then
    raise exception 'Select questions take no text';
  end if;
  v_n := coalesce(cardinality(new.option_ids), 0);
  if v_n = 0 then
    return new;
  end if;
  if (select count(distinct x) from unnest(new.option_ids) x) <> v_n then
    raise exception 'Duplicate option';
  end if;
  if exists (
    select 1 from unnest(new.option_ids) x
    where not exists (
      select 1 from public.survey_options o
      where o.id = x and o.question_id = new.question_id
    )
  ) then
    raise exception 'Option does not belong to this question';
  end if;
  if v_kind = 'single_select' and v_n > 1 then
    raise exception 'Choose one option';
  end if;
  if v_n > 1 and exists (
    select 1 from public.survey_options o
    where o.id = any (new.option_ids) and o.exclusive
  ) then
    raise exception 'An exclusive option cannot be combined with others';
  end if;
  return new;
end;
$$;

drop trigger if exists validate_survey_answer on public.survey_answers;
create trigger validate_survey_answer
  before insert or update on public.survey_answers
  for each row execute function public.validate_survey_answer();

-- Question structure locks at the first response; rules must point at another
-- question in the same survey.
create or replace function public.enforce_survey_question_rules()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_survey uuid;
begin
  -- A question never moves to another survey (that would let rows leave a
  -- locked survey, since only one side would be checked).
  if tg_op = 'UPDATE' and new.survey_id is distinct from old.survey_id then
    raise exception 'A question cannot move to another survey';
  end if;
  v_survey := coalesce(new.survey_id, old.survey_id);

  if public.survey_has_responses(v_survey) then
    if tg_op in ('INSERT', 'DELETE') then
      raise exception 'Survey has responses: questions can no longer be added or removed';
    end if;
    if new.survey_id               is distinct from old.survey_id
       or new.position             is distinct from old.position
       or new.kind                 is distinct from old.kind
       or new.required             is distinct from old.required
       or new.show_if_question_id  is distinct from old.show_if_question_id
       or new.show_if_option_ids   is distinct from old.show_if_option_ids
       or new.required_if_question_id is distinct from old.required_if_question_id
       or new.required_if_option_ids  is distinct from old.required_if_option_ids then
      raise exception 'Survey has responses: only wording can change';
    end if;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  -- Validate a rule only when it is set or changed: an FK's ON DELETE SET NULL
  -- on one rule column must not re-check the other (it may point at the row
  -- being deleted in the same cascade).
  if new.show_if_question_id is not null
     and (tg_op = 'INSERT' or new.show_if_question_id is distinct from old.show_if_question_id)
     and (
       new.show_if_question_id = new.id
       or not exists (select 1 from public.survey_questions q
                      where q.id = new.show_if_question_id and q.survey_id = new.survey_id)
     ) then
    raise exception 'Show-if must refer to another question in this survey';
  end if;
  if new.required_if_question_id is not null
     and (tg_op = 'INSERT' or new.required_if_question_id is distinct from old.required_if_question_id)
     and (
       new.required_if_question_id = new.id
       or not exists (select 1 from public.survey_questions q
                      where q.id = new.required_if_question_id and q.survey_id = new.survey_id)
     ) then
    raise exception 'Required-if must refer to another question in this survey';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_survey_question_rules on public.survey_questions;
create trigger enforce_survey_question_rules
  before insert or update or delete on public.survey_questions
  for each row execute function public.enforce_survey_question_rules();

create or replace function public.enforce_survey_option_lock()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_survey uuid;
begin
  -- An option never moves to another question (same reason as questions).
  if tg_op = 'UPDATE' and new.question_id is distinct from old.question_id then
    raise exception 'An option cannot move to another question';
  end if;
  select survey_id into v_survey from public.survey_questions
  where id = coalesce(new.question_id, old.question_id);

  if v_survey is not null and public.survey_has_responses(v_survey) then
    if tg_op in ('INSERT', 'DELETE') then
      raise exception 'Survey has responses: options can no longer be added or removed';
    end if;
    if new.question_id is distinct from old.question_id
       or new.position  is distinct from old.position
       or new.exclusive is distinct from old.exclusive then
      raise exception 'Survey has responses: only option labels can change';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists enforce_survey_option_lock on public.survey_options;
create trigger enforce_survey_option_lock
  before insert or update or delete on public.survey_options
  for each row execute function public.enforce_survey_option_lock();

-- Lifecycle: draft → open → closed; never back to draft once live (that would
-- hide a survey people have answered).
create or replace function public.enforce_survey_lifecycle()
returns trigger
language plpgsql
as $$
begin
  if old.status <> 'draft' and new.status = 'draft' then
    raise exception 'A survey cannot return to draft once it has opened';
  end if;
  return new;
end;
$$;

drop trigger if exists enforce_survey_lifecycle on public.surveys;
create trigger enforce_survey_lifecycle
  before update on public.surveys
  for each row execute function public.enforce_survey_lifecycle();

-- ----------------------------------------------------------------------------
-- Save a member's response in one transaction: upsert their response row and
-- one answer row per answerable question (null for unanswered or hidden, which
-- is how "hidden answers are discarded" reaches the database without a DELETE
-- policy). SECURITY INVOKER: RLS and the triggers above all apply.
-- p_answers: [{"question_id": uuid, "option_ids": [uuid,...], "text_value": text}]
-- ----------------------------------------------------------------------------
create or replace function public.save_survey_response(p_survey_id uuid, p_answers jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
begin
  insert into public.survey_responses (survey_id, member_id)
  values (p_survey_id, auth.uid())
  on conflict (survey_id, member_id) do update set updated_at = now();

  insert into public.survey_answers (survey_id, member_id, question_id, option_ids, text_value)
  select
    p_survey_id,
    auth.uid(),
    q.id,
    case
      when q.kind in ('single_select', 'multi_select') and jsonb_typeof(a.v -> 'option_ids') = 'array'
        then (select array_agg(x::uuid) from jsonb_array_elements_text(a.v -> 'option_ids') x)
      else null
    end,
    case when q.kind = 'open_text' then nullif(btrim(a.v ->> 'text_value'), '') else null end
  from public.survey_questions q
  left join lateral (
    select e as v
    from jsonb_array_elements(coalesce(p_answers, '[]'::jsonb)) e
    where e ->> 'question_id' = q.id::text
    limit 1
  ) a on true
  where q.survey_id = p_survey_id
    and q.kind <> 'text'
  on conflict (survey_id, member_id, question_id)
  do update set option_ids = excluded.option_ids, text_value = excluded.text_value;
end;
$$;

revoke all on function public.save_survey_response(uuid, jsonb) from public, anon;
grant execute on function public.save_survey_response(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.surveys          enable row level security;
alter table public.survey_questions enable row level security;
alter table public.survey_options   enable row level security;
alter table public.survey_responses enable row level security;
alter table public.survey_answers   enable row level security;

-- surveys: members read non-drafts; admins read and manage everything.
drop policy if exists surveys_select on public.surveys;
create policy surveys_select on public.surveys
  for select to authenticated
  using (public.is_admin() or (public.is_member() and status <> 'draft'));
drop policy if exists surveys_admin_write on public.surveys;
create policy surveys_admin_write on public.surveys
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- questions/options: readable when their survey is not a draft; admin-managed.
drop policy if exists survey_questions_select on public.survey_questions;
create policy survey_questions_select on public.survey_questions
  for select to authenticated
  using (
    public.is_admin()
    or (public.is_member() and exists (
      select 1 from public.surveys s
      where s.id = survey_questions.survey_id and s.status <> 'draft'
    ))
  );
drop policy if exists survey_questions_admin_write on public.survey_questions;
create policy survey_questions_admin_write on public.survey_questions
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists survey_options_select on public.survey_options;
create policy survey_options_select on public.survey_options
  for select to authenticated
  using (
    public.is_admin()
    or (public.is_member() and exists (
      select 1 from public.survey_questions q
      join public.surveys s on s.id = q.survey_id
      where q.id = survey_options.question_id and s.status <> 'draft'
    ))
  );
drop policy if exists survey_options_admin_write on public.survey_options;
create policy survey_options_admin_write on public.survey_options
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- responses: own rows (admins read all). Writes only while the survey is open.
-- No DELETE policy (clear = service role behind requireAdmin()).
drop policy if exists survey_responses_select on public.survey_responses;
create policy survey_responses_select on public.survey_responses
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists survey_responses_insert on public.survey_responses;
create policy survey_responses_insert on public.survey_responses
  for insert to authenticated
  with check (public.is_member() and member_id = auth.uid() and public.survey_accepting(survey_id));
drop policy if exists survey_responses_update on public.survey_responses;
create policy survey_responses_update on public.survey_responses
  for update to authenticated
  using (member_id = auth.uid() and public.survey_accepting(survey_id))
  with check (member_id = auth.uid() and public.survey_accepting(survey_id));

-- answers: same rules as responses.
drop policy if exists survey_answers_select on public.survey_answers;
create policy survey_answers_select on public.survey_answers
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists survey_answers_insert on public.survey_answers;
create policy survey_answers_insert on public.survey_answers
  for insert to authenticated
  with check (public.is_member() and member_id = auth.uid() and public.survey_accepting(survey_id));
drop policy if exists survey_answers_update on public.survey_answers;
create policy survey_answers_update on public.survey_answers
  for update to authenticated
  using (member_id = auth.uid() and public.survey_accepting(survey_id))
  with check (member_id = auth.uid() and public.survey_accepting(survey_id));

grant select, insert, update, delete on
  public.surveys, public.survey_questions, public.survey_options,
  public.survey_responses, public.survey_answers
  to authenticated;
grant all privileges on
  public.surveys, public.survey_questions, public.survey_options,
  public.survey_responses, public.survey_answers
  to service_role;

-- ----------------------------------------------------------------------------
-- Member-visible results: counts only, select questions only, closed surveys
-- only. No member_id, no text_value. (drop + create guards a 42P16 reshape.)
--   votes     = members who ticked this option
--   answered  = members who ticked at least one option on this question
--   responses = members who responded to the survey at all
-- ----------------------------------------------------------------------------
drop view if exists public.survey_option_counts;
create view public.survey_option_counts
with (security_invoker = off) as
  select
    q.survey_id,
    q.id   as question_id,
    o.id   as option_id,
    (select count(*) from public.survey_answers a
       where a.question_id = q.id and o.id = any (a.option_ids))::int as votes,
    (select count(*) from public.survey_answers a
       where a.question_id = q.id and coalesce(cardinality(a.option_ids), 0) > 0)::int as answered,
    (select count(*) from public.survey_responses r
       where r.survey_id = q.survey_id)::int as responses
  from public.survey_questions q
  join public.surveys s        on s.id = q.survey_id
  join public.survey_options o on o.question_id = q.id
  where public.is_member()
    and q.kind in ('single_select', 'multi_select')
    and (s.status = 'closed' or (s.status = 'open' and s.closes_at <= now()));
revoke all on public.survey_option_counts from anon, authenticated;
grant select on public.survey_option_counts to authenticated;

-- Hide the page until it's switched on (admins always see it).
insert into public.feature_flags (key, enabled) values ('/surveys', false)
  on conflict (key) do nothing;
