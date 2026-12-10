-- ============================================================================
-- Cohort Hub — Expertise Exchange v2.
-- ============================================================================
-- Follow-up to 20260721000023_expertise_exchange.sql, applying cohort feedback:
--   1. Study Squads are tied to a course/subject (the hub's `subjects` table),
--      so a squad IS a study group for a subject (e.g. Finance). Expertise boxes
--      stay free-form. New nullable exchange_boxes.subject_id.
--   2. Sessions support any meeting platform (Teams/Zoom/Other), not just Zoom:
--      exchange_sessions.zoom_link → meeting_url, plus meeting_platform.
--   3. Session materials (recording/slide links) attach to a box AND surface in
--      the shared Resources shelf: new resources.exchange_box_id back-reference
--      (a material is just a `resources` row with a url + this box id).
--   4. Seed a core subject list so squads have subjects to pick from
--      (shared with the meeting-scheduler; admin-editable; idempotent by name).
-- Idempotent and safe to re-run.
-- ============================================================================

-- ---- 1. Squads ↔ subjects ----
alter table public.exchange_boxes
  add column if not exists subject_id uuid references public.subjects (id) on delete set null;
create index if not exists exchange_boxes_subject_idx
  on public.exchange_boxes (subject_id);

-- ---- 2. Generalize the session meeting link beyond Zoom ----
alter table public.exchange_sessions
  add column if not exists meeting_platform text not null default 'zoom'
    check (meeting_platform in ('teams', 'zoom', 'other'));

-- Rename zoom_link → meeting_url once (guarded so a re-run is a no-op). The
-- https CHECK constraint travels with the column, and Teams/Zoom links are both
-- https, so it still holds.
do $$
begin
  if exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'exchange_sessions'
      and column_name = 'zoom_link'
  ) and not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'exchange_sessions'
      and column_name = 'meeting_url'
  ) then
    alter table public.exchange_sessions rename column zoom_link to meeting_url;
  end if;
end $$;
-- Safety net if the table was ever created without the original column.
alter table public.exchange_sessions add column if not exists meeting_url text;

-- ---- 3. Session materials surface in the Resources shelf ----
-- A material is a normal `resources` row (url set, file_path null) tagged with
-- the box it came from, so it shows on the session card AND in /resources.
alter table public.resources
  add column if not exists exchange_box_id uuid references public.exchange_boxes (id) on delete cascade;
create index if not exists resources_exchange_box_idx
  on public.resources (exchange_box_id);

-- ---- 4. Subjects for study squads ----
-- Squads reuse the hub's existing `subjects` table (admin-managed under Meeting
-- scheduling). We deliberately do NOT seed a subject list here — the squad
-- picker reads whatever subjects already exist in the DB, so the two features
-- stay in sync and we never inject invented course names.
