-- ============================================================================
-- Cohort Hub — role grants
-- ============================================================================
-- Supabase normally auto-grants table privileges to its roles, but that didn't
-- apply to the tables created here (symptom: service_role hitting
-- "permission denied for table allowlist"). Grant explicitly. RLS still gates
-- WHICH rows each role can see — these grants only allow the operation at all.
-- Idempotent and safe to re-run.
-- ============================================================================

grant usage on schema public to anon, authenticated, service_role;

-- service_role bypasses RLS and needs full access (admin client, notifications…).
grant all privileges on all tables    in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all functions in schema public to service_role;

-- authenticated members: DML allowed; RLS policies restrict to permitted rows.
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

-- Future objects created by this role inherit the same grants.
alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant all on sequences to service_role;
alter default privileges in schema public
  grant all on functions to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public
  grant usage, select on sequences to authenticated;
