-- ============================================================================
-- Cohort Hub — resource links (a resource can be an uploaded file OR a
-- pasted URL, e.g. a Google Drive link).
-- ============================================================================
-- Makes file_path optional, adds url, and requires exactly one of the two.
-- Idempotent and safe to re-run.
-- ============================================================================

alter table public.resources add column if not exists url text;
alter table public.resources alter column file_path drop not null;

-- Exactly one of (file_path, url) must be set. drop+add so a re-run is clean.
alter table public.resources drop constraint if exists resources_file_or_url;
alter table public.resources
  add constraint resources_file_or_url
  check ((file_path is not null) <> (url is not null));
