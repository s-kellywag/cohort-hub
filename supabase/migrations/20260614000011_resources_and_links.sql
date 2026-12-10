-- ============================================================================
-- Cohort Hub — resource shelf + group links
-- ============================================================================
-- A shared per-subject document shelf (cheat sheets, notes) and an editable
-- group-WhatsApp link. Idempotent.
-- ============================================================================

-- Group links config (WhatsApp). Admin-editable via app_config (admin-only RLS;
-- read server-side). Starts empty; an admin pastes the group's invite link.
insert into public.app_config (key, value) values
  ('WHATSAPP_URL', '')
on conflict (key) do nothing;

-- ----------------------------------------------------------------------------
-- Resources: shared documents grouped by subject/course.
-- ----------------------------------------------------------------------------
create table if not exists public.resources (
  id           uuid primary key default gen_random_uuid(),
  course       text not null,
  title        text not null,
  file_path    text not null,
  uploaded_by  uuid references public.members (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists resources_course_idx on public.resources (course);

alter table public.resources enable row level security;
-- Members read all (shared shelf); upload as themselves; uploader or admin deletes.
drop policy if exists resources_select on public.resources;
create policy resources_select on public.resources
  for select to authenticated using (public.is_member());
drop policy if exists resources_insert on public.resources;
create policy resources_insert on public.resources
  for insert to authenticated with check (public.is_member() and uploaded_by = auth.uid());
drop policy if exists resources_delete on public.resources;
create policy resources_delete on public.resources
  for delete to authenticated using (uploaded_by = auth.uid() or public.is_admin());

grant all on public.resources to service_role;
grant select, insert, update, delete on public.resources to authenticated;

-- Private Storage bucket for resource files (uploaded/served via service role).
insert into storage.buckets (id, name, public)
values ('resources', 'resources', false)
on conflict (id) do nothing;
