-- ============================================================================
-- Cohort Hub — feature flags (admin-controlled page visibility).
-- ============================================================================
-- Admins always see every page; members see a page only when its flag is
-- enabled. A missing row defaults to visible (see src/lib/pages.ts), so seeding
-- every current page as enabled keeps behavior unchanged until an admin toggles
-- something. Idempotent and safe to re-run.
-- ============================================================================

create table if not exists public.feature_flags (
  key         text primary key,        -- the page href, e.g. '/scheduling'
  enabled     boolean not null default true,
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.members (id) on delete set null
);

alter table public.feature_flags enable row level security;

-- Members read flags (to render their nav); admins write.
drop policy if exists feature_flags_select on public.feature_flags;
create policy feature_flags_select on public.feature_flags
  for select to authenticated using (public.is_member());
drop policy if exists feature_flags_admin_write on public.feature_flags;
create policy feature_flags_admin_write on public.feature_flags
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select, insert, update, delete on public.feature_flags to authenticated;
grant all privileges on public.feature_flags to service_role;

-- Seed the toggleable pages, all visible. on conflict do nothing keeps any
-- admin changes on re-run.
insert into public.feature_flags (key, enabled)
values
  ('/calendar', true),
  ('/events', true),
  ('/residentials', true),
  ('/topics', true),
  ('/scheduling', true),
  ('/resources', true),
  ('/announcements', true),
  ('/feedback', true),
  ('/about', true)
on conflict (key) do nothing;
