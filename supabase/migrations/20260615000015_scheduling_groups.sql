-- ============================================================================
-- Cohort Hub — Meeting scheduling helper: subjects, working groups,
-- member timezones.
-- ============================================================================
-- Working groups (4-6 people) are assigned by the program office and
-- may span multiple subjects. Admins configure them here; members read them to
-- find teammates and coordinate meeting times across timezones.
--
-- Security model:
--   * subjects / groups / group_members / group_subjects: members read,
--     admins write (mirrors key_dates / residentials).
--   * EXCEPTION: any member OF a group may update that group's WhatsApp link
--     (a shared coordination convenience). A guard trigger ensures non-admins
--     can change only `whatsapp_url`, never the group name.
--   * Member timezone/home-city/working-hours are self-editable (the existing
--     guard_member_update trigger already lets members edit non-privileged
--     columns on their own row), and exposed to other members through the
--     member-visible `cohort_member_profiles` view.
-- Idempotent and safe to re-run.
-- ============================================================================

-- ---- Member scheduling profile columns ----
-- timezone is an IANA name (e.g. 'Europe/Paris'); the rest are optional.
alter table public.members add column if not exists timezone   text;
alter table public.members add column if not exists home_city  text;
-- Usual working/availability window as local hour-of-day [0..24); null = unset.
alter table public.members add column if not exists work_start smallint;
alter table public.members add column if not exists work_end   smallint;

-- ---- Tables ----
create table if not exists public.subjects (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  code        text,
  created_at  timestamptz not null default now()
);

create table if not exists public.groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  whatsapp_url text,
  created_at   timestamptz not null default now()
);

create table if not exists public.group_members (
  group_id   uuid not null references public.groups (id)  on delete cascade,
  member_id  uuid not null references public.members (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, member_id)
);
create index if not exists group_members_member_idx on public.group_members (member_id);

create table if not exists public.group_subjects (
  group_id   uuid not null references public.groups (id)   on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (group_id, subject_id)
);
create index if not exists group_subjects_subject_idx on public.group_subjects (subject_id);

-- ---- Guard: non-admins may only edit a group's whatsapp_url ----
create or replace function public.guard_group_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    new.id         := old.id;
    new.name       := old.name;
    new.created_at := old.created_at;
    -- whatsapp_url is left as-is (the one field members may change)
  end if;
  return new;
end;
$$;

drop trigger if exists guard_group_update_trigger on public.groups;
create trigger guard_group_update_trigger
  before update on public.groups
  for each row execute function public.guard_group_update();

-- ---- RLS ----
alter table public.subjects       enable row level security;
alter table public.groups         enable row level security;
alter table public.group_members  enable row level security;
alter table public.group_subjects enable row level security;

-- subjects: members read, admins write.
drop policy if exists subjects_select on public.subjects;
create policy subjects_select on public.subjects
  for select to authenticated using (public.is_member());
drop policy if exists subjects_admin_write on public.subjects;
create policy subjects_admin_write on public.subjects
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- groups: members read; admins insert/delete; admins OR a group member update
-- (the guard trigger restricts members to whatsapp_url only).
drop policy if exists groups_select on public.groups;
create policy groups_select on public.groups
  for select to authenticated using (public.is_member());
drop policy if exists groups_admin_insert on public.groups;
create policy groups_admin_insert on public.groups
  for insert to authenticated with check (public.is_admin());
drop policy if exists groups_admin_delete on public.groups;
create policy groups_admin_delete on public.groups
  for delete to authenticated using (public.is_admin());
drop policy if exists groups_update on public.groups;
create policy groups_update on public.groups
  for update to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = groups.id and gm.member_id = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.group_members gm
      where gm.group_id = groups.id and gm.member_id = auth.uid()
    )
  );

-- group_members: members read, admins write.
drop policy if exists group_members_select on public.group_members;
create policy group_members_select on public.group_members
  for select to authenticated using (public.is_member());
drop policy if exists group_members_admin_write on public.group_members;
create policy group_members_admin_write on public.group_members
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- group_subjects: members read, admins write.
drop policy if exists group_subjects_select on public.group_subjects;
create policy group_subjects_select on public.group_subjects
  for select to authenticated using (public.is_member());
drop policy if exists group_subjects_admin_write on public.group_subjects;
create policy group_subjects_admin_write on public.group_subjects
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ---- Member-visible profile view (names + scheduling fields) ----
-- Like cohort_members but with the fields the scheduler needs. No email/role.
-- drop+create (not OR REPLACE) so a full re-run can reshape the columns.
drop view if exists public.cohort_member_profiles;
create view public.cohort_member_profiles
with (security_invoker = off) as
  select m.id, m.name, m.timezone, m.home_city, m.work_start, m.work_end
  from public.members m
  where m.archived_at is null
    and public.is_member();
revoke all on public.cohort_member_profiles from anon;
grant select on public.cohort_member_profiles to authenticated;

-- ---- Grants (explicit, mirrors role_grants migration) ----
grant select, insert, update, delete
  on public.subjects, public.groups, public.group_members, public.group_subjects
  to authenticated;
grant all privileges
  on public.subjects, public.groups, public.group_members, public.group_subjects
  to service_role;
