-- ============================================================================
-- Cohort Hub — Phase 4: announcements
-- ============================================================================
-- Reps/admin post short announcements shown on the dashboard (brief §5.5).
-- Members read; admins write.
-- ============================================================================

create table if not exists public.announcements (
  id          uuid primary key default gen_random_uuid(),
  title       text not null,
  body        text not null,
  posted_by   uuid references public.members (id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists announcements_created_idx
  on public.announcements (created_at desc);

alter table public.announcements enable row level security;

-- Members read; admins manage. (posted_by here is fine to expose — announcements
-- are official, not pseudonymous.)
drop policy if exists announcements_select on public.announcements;
create policy announcements_select on public.announcements
  for select to authenticated using (public.is_member());
drop policy if exists announcements_admin_write on public.announcements;
create policy announcements_admin_write on public.announcements
  for all to authenticated using (public.is_admin()) with check (public.is_admin());
