-- ============================================================================
-- Class-time poll: optional response due date (display + admin-set).
-- ============================================================================
alter table public.timeslot_polls add column if not exists response_due date;
