-- ============================================================================
-- Cohort Hub — "Contribute" page feature flag.
-- ============================================================================
-- A content-only page (no data model) inviting classmates to prototype features
-- and hand them off with the prompt on that page. Seed the flag OFF so
-- it ships hidden until an admin switches it on (a missing flag defaults to
-- visible, so the row must exist as false). Idempotent.
-- ============================================================================

insert into public.feature_flags (key, enabled) values ('/contribute', false)
  on conflict (key) do nothing;
