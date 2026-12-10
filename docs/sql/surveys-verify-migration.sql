-- ============================================================================
-- Surveys — did migration 20261020000001_surveys.sql actually land?
-- ============================================================================
-- READ-ONLY. Paste into Supabase → SQL Editor and Run after applying the
-- migration (a green "Success" can be a silent no-op). Every row should say
-- ok = true. Any false: re-run the migration and check this again before
-- deploying code that uses surveys.
-- ============================================================================

with
  tbl as (
    select c.relname, c.relrowsecurity
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
  ),
  pol as (
    select tablename, policyname, cmd from pg_policies where schemaname = 'public'
  ),
  trg as (
    select c.relname, t.tgname
    from pg_trigger t join pg_class c on c.oid = t.tgrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and not t.tgisinternal
  )
select 'table surveys exists'                    as check_item, exists (select 1 from tbl where relname = 'surveys') as ok
union all select 'table survey_questions exists',  exists (select 1 from tbl where relname = 'survey_questions')
union all select 'table survey_options exists',    exists (select 1 from tbl where relname = 'survey_options')
union all select 'table survey_responses exists',  exists (select 1 from tbl where relname = 'survey_responses')
union all select 'table survey_answers exists',    exists (select 1 from tbl where relname = 'survey_answers')
union all select 'RLS enabled on all five survey tables',
  (select count(*) = 5 from tbl where relname in
     ('surveys','survey_questions','survey_options','survey_responses','survey_answers') and relrowsecurity)
union all select 'surveys.notified_at column exists',
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'surveys' and column_name = 'notified_at')
union all select 'survey_questions.required_if_option_ids column exists',
  exists (select 1 from information_schema.columns
          where table_schema = 'public' and table_name = 'survey_questions' and column_name = 'required_if_option_ids')
union all select 'NO delete policy on survey_responses',
  not exists (select 1 from pol where tablename = 'survey_responses' and cmd in ('DELETE', 'ALL'))
union all select 'NO delete policy on survey_answers',
  not exists (select 1 from pol where tablename = 'survey_answers' and cmd in ('DELETE', 'ALL'))
union all select 'member insert/update policies on responses (2)',
  (select count(*) = 2 from pol where tablename = 'survey_responses'
     and policyname in ('survey_responses_insert', 'survey_responses_update'))
union all select 'member insert/update policies on answers (2)',
  (select count(*) = 2 from pol where tablename = 'survey_answers'
     and policyname in ('survey_answers_insert', 'survey_answers_update'))
union all select 'trigger: closing enforced on responses',
  exists (select 1 from trg where relname = 'survey_responses' and tgname = 'enforce_survey_open_responses')
union all select 'trigger: closing enforced on answers',
  exists (select 1 from trg where relname = 'survey_answers' and tgname = 'enforce_survey_open_answers')
union all select 'trigger: answer shape validated',
  exists (select 1 from trg where relname = 'survey_answers' and tgname = 'validate_survey_answer')
union all select 'trigger: question structure lock',
  exists (select 1 from trg where relname = 'survey_questions' and tgname = 'enforce_survey_question_rules')
union all select 'trigger: option structure lock',
  exists (select 1 from trg where relname = 'survey_options' and tgname = 'enforce_survey_option_lock')
union all select 'trigger: no return to draft',
  exists (select 1 from trg where relname = 'surveys' and tgname = 'enforce_survey_lifecycle')
union all select 'function save_survey_response exists',
  exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'public' and p.proname = 'save_survey_response')
union all select 'anon cannot execute save_survey_response',
  not has_function_privilege('anon', 'public.save_survey_response(uuid, jsonb)', 'execute')
union all select 'view survey_option_counts exists',
  exists (select 1 from information_schema.views
          where table_schema = 'public' and table_name = 'survey_option_counts')
union all select 'view survey_option_counts has no member_id / text_value column',
  not exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'survey_option_counts'
                and column_name in ('member_id', 'text_value'))
union all select 'view survey_option_counts is security_invoker = off',
  exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'public' and c.relname = 'survey_option_counts'
            and not coalesce('security_invoker=true' = any (c.reloptions)
                             or 'security_invoker=on' = any (c.reloptions), false))
union all select 'anon cannot read survey_option_counts',
  not has_table_privilege('anon', 'public.survey_option_counts', 'select')
union all select 'feature flag /surveys exists',
  exists (select 1 from public.feature_flags where key = '/surveys')
union all select 'feature flag /surveys is OFF (until launch)',
  coalesce((select not enabled from public.feature_flags where key = '/surveys'), false);
