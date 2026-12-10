-- ============================================================================
-- Cohort Hub — Phase 0: members, allowlist, RLS baseline
-- ============================================================================
-- Security model (brief §4):
--   * Membership enforced at login (allowlist) AND at the data layer (RLS).
--   * A `members` row exists ONLY for allowlisted emails (created by trigger),
--     so even a leaked anon key + valid auth session can't read cohort data
--     without being a real member.
--   * Authorship/role checks run server-side via RLS, never hidden UI alone.
-- ============================================================================

create extension if not exists citext;

-- ----------------------------------------------------------------------------
-- Tables
-- ----------------------------------------------------------------------------

-- Permitted emails at the allowed domain. Admin-managed. `role` lets admins pre-assign a
-- member/admin role before the person ever logs in (bootstraps the first admin
-- and supports rep assignment). `status` supports revocation.
create table if not exists public.allowlist (
  email       citext primary key,
  role        text not null default 'member' check (role in ('member', 'admin')),
  status      text not null default 'active'  check (status in ('active', 'revoked')),
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- Minimal member record (no directory — brief §5.2). `id` mirrors the Supabase
-- auth user id. `archived_at` supports the read-only graduation archive policy
-- and is also set on revocation to cut off access immediately.
create table if not exists public.members (
  id           uuid primary key references auth.users (id) on delete cascade,
  email        citext not null unique,
  name         text,
  role         text not null default 'member' check (role in ('member', 'admin')),
  created_at   timestamptz not null default now(),
  archived_at  timestamptz
);

-- ----------------------------------------------------------------------------
-- Authorization helpers (SECURITY DEFINER → bypass RLS to avoid recursion)
-- ----------------------------------------------------------------------------

create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.id = auth.uid() and m.archived_at is null
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.members m
    where m.id = auth.uid()
      and m.role = 'admin'
      and m.archived_at is null
  );
$$;

-- ----------------------------------------------------------------------------
-- Provision a member row on first login — ONLY for allowlisted emails.
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.members (id, email, role)
  select new.id, new.email, a.role
  from public.allowlist a
  where a.email = new.email
    and a.status = 'active'
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- Prevent privilege escalation: members may edit only their own `name`.
-- Admins may change anything (role/email/archive). Resets protected columns for
-- non-admin updates.
-- ----------------------------------------------------------------------------
create or replace function public.guard_member_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    new.id          := old.id;
    new.email       := old.email;
    new.role        := old.role;
    new.created_at  := old.created_at;
    new.archived_at := old.archived_at;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_member_update_trigger on public.members;
create trigger guard_member_update_trigger
  before update on public.members
  for each row execute function public.guard_member_update();

-- ----------------------------------------------------------------------------
-- Row-Level Security
-- ----------------------------------------------------------------------------
alter table public.members  enable row level security;
alter table public.allowlist enable row level security;

-- members: read your own row; admins read all. (No directory for members.)
drop policy if exists members_select on public.members;
create policy members_select on public.members
  for select to authenticated
  using (id = auth.uid() or public.is_admin());

-- members: update your own row (column-guarded by trigger) or admin updates any.
drop policy if exists members_update on public.members;
create policy members_update on public.members
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- members: only admins may delete (offboarding). Inserts happen via the trigger.
drop policy if exists members_delete on public.members;
create policy members_delete on public.members
  for delete to authenticated
  using (public.is_admin());

-- allowlist: admin-only for everything. Members never see the allowlist (keeps
-- the neutral login message honest). Pre-auth checks use the service role,
-- which bypasses RLS entirely.
drop policy if exists allowlist_admin_all on public.allowlist;
create policy allowlist_admin_all on public.allowlist
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());
