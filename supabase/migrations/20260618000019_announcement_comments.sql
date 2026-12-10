-- ============================================================================
-- Cohort Hub — comments on announcements.
-- ============================================================================
-- Attributed (not pseudonymous — announcements are official). Members comment
-- and edit their own; admins can lock commenting per announcement and can
-- moderate (delete) any comment. Idempotent and safe to re-run.
-- ============================================================================

alter table public.announcements
  add column if not exists comments_locked boolean not null default false;

create table if not exists public.announcement_comments (
  id              uuid primary key default gen_random_uuid(),
  announcement_id uuid not null references public.announcements (id) on delete cascade,
  member_id       uuid not null references public.members (id)       on delete cascade,
  body            text not null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz
);
create index if not exists announcement_comments_idx
  on public.announcement_comments (announcement_id, created_at);

alter table public.announcement_comments enable row level security;

-- Members read all comments (attributed, cohort-visible).
drop policy if exists announcement_comments_select on public.announcement_comments;
create policy announcement_comments_select on public.announcement_comments
  for select to authenticated using (public.is_member());

-- Insert your own comment, but only while the announcement isn't locked.
drop policy if exists announcement_comments_insert on public.announcement_comments;
create policy announcement_comments_insert on public.announcement_comments
  for insert to authenticated
  with check (
    public.is_member()
    and member_id = auth.uid()
    and exists (
      select 1 from public.announcements a
      where a.id = announcement_id and a.comments_locked = false
    )
  );

-- Edit your own; admins may edit/moderate any. (Lock-on-edit enforced in the
-- server action.)
drop policy if exists announcement_comments_update on public.announcement_comments;
create policy announcement_comments_update on public.announcement_comments
  for update to authenticated
  using (member_id = auth.uid() or public.is_admin())
  with check (member_id = auth.uid() or public.is_admin());

drop policy if exists announcement_comments_delete on public.announcement_comments;
create policy announcement_comments_delete on public.announcement_comments
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

grant select, insert, update, delete on public.announcement_comments to authenticated;
grant all privileges on public.announcement_comments to service_role;
