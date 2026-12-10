-- ============================================================================
-- Class-time poll: optional free-text comment on a response (≤300 chars,
-- enforced in the app). Available for both "current is fine" and "suggest a
-- window" responses. Idempotent.
-- ============================================================================
alter table public.timeslot_responses add column if not exists comment text;
