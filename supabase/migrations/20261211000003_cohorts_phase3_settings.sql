-- ============================================================================
-- Cohort Hub — multi-cohort, phase 3 of 4: settings and page switches per
-- cohort.
-- ============================================================================
-- Needs phases 1 and 2. Idempotent.
--
-- app_config (LMS links, the cohort's group chat link, the switch anchor)
-- and feature_flags (which pages members see, archived pages) were one set for
-- the whole hub. Each row now belongs to a cohort; existing rows go to the
-- first cohort. A new cohort starts with no rows: pages use their defaults and
-- links are empty until its admins set them. The app writes (cohort_id, key).
-- ============================================================================

do $$
declare t text;
begin
  foreach t in array array['app_config', 'feature_flags'] loop
    execute format('alter table public.%I add column if not exists cohort_id uuid references public.cohorts (id)', t);
    execute format('update public.%I set cohort_id = public.first_cohort() where cohort_id is null', t);
    execute format('alter table public.%I alter column cohort_id set default public.default_cohort()', t);
    execute format('alter table public.%I alter column cohort_id set not null', t);
    -- The key is now unique per cohort, not across the hub.
    execute format('alter table public.%I drop constraint if exists %I', t, t || '_pkey');
    execute format('alter table public.%I add primary key (cohort_id, key)', t);
  end loop;
end $$;

drop policy if exists app_config_admin_all on public.app_config;
create policy app_config_admin_all on public.app_config
  for all to authenticated
  using (public.can_admin_cohort(cohort_id))
  with check (public.can_admin_cohort(cohort_id));

drop policy if exists feature_flags_select on public.feature_flags;
create policy feature_flags_select on public.feature_flags
  for select to authenticated using (public.can_see_cohort(cohort_id));
drop policy if exists feature_flags_admin_write on public.feature_flags;
create policy feature_flags_admin_write on public.feature_flags
  for all to authenticated
  using (public.can_admin_cohort(cohort_id))
  with check (public.can_admin_cohort(cohort_id));
