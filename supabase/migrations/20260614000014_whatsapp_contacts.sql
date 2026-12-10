-- ============================================================================
-- Cohort Hub — optional WhatsApp contact numbers
-- ============================================================================
-- A member can add an optional personal WhatsApp number (profile), and whoever
-- posts a social event or residential gathering can add an optional organizer
-- WhatsApp number for that event. All optional, all nullable. Idempotent.
-- ============================================================================

alter table public.members            add column if not exists whatsapp text;
alter table public.events             add column if not exists whatsapp text;
alter table public.residential_events add column if not exists whatsapp text;

-- Expose the member's chosen WhatsApp through the member-visible names view so
-- classmates can reach them (e.g. next to their residential stay). It's opt-in:
-- the column is null unless the member sets it. drop+create (not OR REPLACE) so a
-- re-run of the full script can reshape the view's columns.
drop view if exists public.cohort_members;
create view public.cohort_members
with (security_invoker = off) as
  select m.id, m.name, m.whatsapp
  from public.members m
  where m.archived_at is null
    and public.is_member();
revoke all on public.cohort_members from anon;
grant select on public.cohort_members to authenticated;
