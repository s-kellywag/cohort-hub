-- ============================================================================
-- Surveys: must-refuse checks (row-level security for surveys)
-- ============================================================================
-- WHAT IT DOES
--   Proves, at the DATA LAYER, that a signed-in member is refused when they try
--   each forbidden action. It creates throwaway test surveys, then
--   impersonates a real member (`set local role authenticated` + the JWT claims
--   Supabase sets for a signed-in user) and tries every forbidden action.
--
-- HOW TO RUN (Supabase → SQL Editor, after the migration is applied)
--   Paste this whole file and Run. It needs at least two active members, one
--   of them a non-admin. No real names or emails are in this file: the members
--   are picked by query.
--
-- WHAT YOU SHOULD SEE
--   The run ENDS WITH AN ERROR ON PURPOSE. Raising an error is what rolls the
--   whole transaction back, so the test surveys and answers are never saved.
--   Read the error message: it is the report. The first line should say
--   "ALL CHECKS PASSED" and every line below it should start with PASS.
--   Any line starting with FAIL means a member could do something they must
--   not — stop and report it before the Surveys page is switched on.
--
-- Nothing in here changes data permanently: everything happens inside one
-- statement, and the final RAISE rolls it all back.
-- ============================================================================

do $$
declare
  v_a        uuid;   -- the member we impersonate (a non-admin)
  v_b        uuid;   -- another member whose answers must stay private
  v_open     uuid;   -- open survey (closes in 7 days); later closed for the results checks
  v_draft    uuid;   -- draft survey
  v_expired  uuid;   -- "open" survey whose closes_at has passed
  v_q_sel    uuid;   -- multi-select question in v_open
  v_q_txt    uuid;   -- open-text question in v_open
  v_q_extra  uuid;   -- open-text question in v_open that B has NOT answered
  v_o1       uuid;
  v_o2       uuid;
  v_q_exp    uuid;
  v_n        int;
  v_b_answers int;
  v_results  text[] := '{}';
  v_fails    int := 0;
  v_report   text;
begin
  -- ---------------------------------------------------------------- members
  select id into v_a from public.members
   where role = 'member' and archived_at is null
   order by created_at limit 1;
  select id into v_b from public.members
   where archived_at is null and id <> coalesce(v_a, repeat('0', 32)::uuid)
   order by created_at limit 1;
  if v_a is null or v_b is null then
    raise exception 'SKIPPED: needs at least two active members, one of them a non-admin.';
  end if;

  -- ---------------------------------------------------------------- setup (as the SQL editor's owner role)
  insert into public.surveys (title, status, opens_at, closes_at)
  values ('[must-refuse test] open', 'open', now(), now() + interval '7 days')
  returning id into v_open;
  insert into public.surveys (title, status)
  values ('[must-refuse test] draft', 'draft')
  returning id into v_draft;
  insert into public.surveys (title, status, opens_at, closes_at)
  values ('[must-refuse test] expired', 'open', now() - interval '2 days', now() - interval '1 hour')
  returning id into v_expired;

  insert into public.survey_questions (survey_id, position, kind, prompt, required)
  values (v_open, 1, 'multi_select', 'Pick any', true) returning id into v_q_sel;
  insert into public.survey_questions (survey_id, position, kind, prompt)
  values (v_open, 2, 'open_text', 'Say something') returning id into v_q_txt;
  insert into public.survey_questions (survey_id, position, kind, prompt)
  values (v_open, 3, 'open_text', 'Anything else') returning id into v_q_extra;
  insert into public.survey_options (question_id, position, label) values (v_q_sel, 1, 'One') returning id into v_o1;
  insert into public.survey_options (question_id, position, label) values (v_q_sel, 2, 'Two') returning id into v_o2;
  insert into public.survey_questions (survey_id, position, kind, prompt)
  values (v_draft, 1, 'open_text', 'Draft question');
  insert into public.survey_questions (survey_id, position, kind, prompt)
  values (v_expired, 1, 'open_text', 'Too late') returning id into v_q_exp;

  -- Member B answers the open survey (private data the checks try to reach).
  insert into public.survey_responses (survey_id, member_id) values (v_open, v_b);
  insert into public.survey_answers (survey_id, member_id, question_id, option_ids)
  values (v_open, v_b, v_q_sel, array[v_o1]);
  insert into public.survey_answers (survey_id, member_id, question_id, text_value)
  values (v_open, v_b, v_q_txt, 'private open-text answer');
  select count(*) into v_b_answers from public.survey_answers where member_id = v_b and survey_id = v_open;

  -- ---------------------------------------------------------------- become member A
  perform set_config('request.jwt.claims',
                     json_build_object('sub', v_a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', v_a::text, true);
  execute 'set local role authenticated';

  -- 1. A member reads another member's answers.
  select count(*) into v_n from public.survey_answers where member_id = v_b;
  v_results := v_results || format('%s  1. Read another member''s answers: %s row(s) visible (B has %s).',
    case when v_n = 0 and v_b_answers > 0 then 'PASS' else 'FAIL' end, v_n, v_b_answers);
  select count(*) into v_n from public.survey_responses where member_id = v_b;
  v_results := v_results || format('%s  1b. Read another member''s response row: %s row(s) visible.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- 2. A member reads a draft survey (survey, questions).
  select count(*) into v_n from public.surveys where id = v_draft;
  v_results := v_results || format('%s  2. Read a draft survey: %s row(s) visible.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  select count(*) into v_n from public.survey_questions where survey_id = v_draft;
  v_results := v_results || format('%s  2b. Read a draft survey''s questions: %s row(s) visible.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  -- control: the open survey IS visible, so the 0 above is not vacuous.
  select count(*) into v_n from public.surveys where id = v_open;
  v_results := v_results || format('%s  2c. (control) Open survey is visible to members: %s row(s).',
    case when v_n = 1 then 'PASS' else 'FAIL' end, v_n);

  -- 3. A member reads the results before the survey closes.
  select count(*) into v_n from public.survey_option_counts where survey_id = v_open;
  v_results := v_results || format('%s  3. Read results before close: %s row(s) visible.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- 4. A member writes after closes_at (direct insert, and the save RPC).
  begin
    insert into public.survey_responses (survey_id, member_id) values (v_expired, v_a);
    v_results := v_results || 'FAIL  4. Write after closes_at (insert): accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  4. Write after closes_at (insert): refused — ' || sqlerrm);
  end;
  begin
    perform public.save_survey_response(v_expired,
      jsonb_build_array(jsonb_build_object('question_id', v_q_exp, 'text_value', 'late')));
    v_results := v_results || 'FAIL  4b. Write after closes_at (save RPC): accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  4b. Write after closes_at (save RPC): refused — ' || sqlerrm);
  end;

  -- 5. A member inserts a second response.
  begin
    insert into public.survey_responses (survey_id, member_id) values (v_open, v_a);
    v_results := v_results || 'PASS  5a. (control) First response accepted while open.'::text;
  exception when others then
    v_fails := v_fails + 1;
    v_results := v_results || ('FAIL  5a. (control) First response was refused — ' || sqlerrm);
  end;
  begin
    insert into public.survey_responses (survey_id, member_id) values (v_open, v_a);
    v_results := v_results || 'FAIL  5. Second response: accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  5. Second response: refused — ' || sqlerrm);
  end;

  -- 5b/5c. A member writes or edits answers as someone else.
  begin
    -- B has a response row but no answer to v_q_extra, so only RLS can refuse this.
    insert into public.survey_answers (survey_id, member_id, question_id, text_value)
    values (v_open, v_b, v_q_extra, 'written by someone else');
    v_results := v_results || 'FAIL  5b. Write an answer as another member: accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  5b. Write an answer as another member: refused — ' || sqlerrm);
  end;
  update public.survey_answers set text_value = 'tampered' where member_id = v_b;
  get diagnostics v_n = row_count;
  v_results := v_results || format('%s  5c. Edit another member''s answers: %s row(s) changed.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  delete from public.survey_responses where member_id = v_a;
  get diagnostics v_n = row_count;
  v_results := v_results || format('%s  5d. Delete own response (no DELETE policy): %s row(s) deleted.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- 6. A non-admin creates or edits surveys.
  begin
    insert into public.surveys (title) values ('[must-refuse test] member-made');
    v_results := v_results || 'FAIL  6. Member creates a survey: accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  6. Member creates a survey: refused — ' || sqlerrm);
  end;
  update public.surveys set title = 'tampered' where id = v_open;
  get diagnostics v_n = row_count;
  v_results := v_results || format('%s  6b. Member edits a survey: %s row(s) changed.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  begin
    -- v_expired has no responses, so the structure lock can't be what refuses this.
    insert into public.survey_questions (survey_id, position, kind, prompt)
    values (v_expired, 9, 'open_text', 'member-added');
    v_results := v_results || 'FAIL  6c. Member adds a question: accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  6c. Member adds a question: refused — ' || sqlerrm);
  end;
  begin
    insert into public.survey_options (question_id, position, label) values (v_q_exp, 9, 'member-added');
    v_results := v_results || 'FAIL  6d. Member adds an option: accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  6d. Member adds an option: refused — ' || sqlerrm);
  end;
  update public.survey_options set label = 'tampered' where id = v_o1;
  get diagnostics v_n = row_count;
  v_results := v_results || format('%s  6e. Member edits an option: %s row(s) changed.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  delete from public.surveys where id = v_open;
  get diagnostics v_n = row_count;
  v_results := v_results || format('%s  6f. Member deletes a survey: %s row(s) deleted.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);

  -- ---------------------------------------------------------------- close the open survey (as owner)
  execute 'reset role';
  update public.surveys set status = 'closed', closes_at = now() where id = v_open;
  execute 'set local role authenticated';

  -- 7. A member reads open-text answers via the results view.
  begin
    execute 'select text_value from public.survey_option_counts limit 1';
    v_results := v_results || 'FAIL  7. Results view exposes text_value.'::text;
  exception when others then
    v_results := v_results || ('PASS  7. Results view has no text column — ' || sqlerrm);
  end;
  begin
    execute 'select member_id from public.survey_option_counts limit 1';
    v_results := v_results || 'FAIL  7b. Results view exposes member_id.'::text;
  exception when others then
    v_results := v_results || ('PASS  7b. Results view has no member column — ' || sqlerrm);
  end;
  select count(*) into v_n from public.survey_option_counts where question_id = v_q_txt;
  v_results := v_results || format('%s  7c. Results view rows for the open-text question: %s.',
    case when v_n = 0 then 'PASS' else 'FAIL' end, v_n);
  select coalesce(sum(votes), -1) into v_n from public.survey_option_counts where question_id = v_q_sel;
  v_results := v_results || format('%s  7d. (control) After closing, members see select totals: %s vote(s).',
    case when v_n = 1 then 'PASS' else 'FAIL' end, v_n);

  -- 8. A member writes after an admin closes early.
  begin
    perform public.save_survey_response(v_open,
      jsonb_build_array(jsonb_build_object('question_id', v_q_sel, 'option_ids', jsonb_build_array(v_o2))));
    v_results := v_results || 'FAIL  8. Write after early close (save RPC): accepted.'::text;
  exception when others then
    v_results := v_results || ('PASS  8. Write after early close (save RPC): refused — ' || sqlerrm);
  end;

  execute 'reset role';

  -- ---------------------------------------------------------------- report (and roll back)
  select count(*) into v_fails from unnest(v_results) r where r like 'FAIL%';
  v_report := case when v_fails = 0
                   then format('ALL CHECKS PASSED (%s checks).', cardinality(v_results))
                   else format('%s CHECK(S) FAILED of %s.', v_fails, cardinality(v_results)) end
           || E'\nThis error is deliberate: it rolls back the test data.\n'
           || array_to_string(v_results, E'\n');
  raise exception '%', v_report;
end
$$;
