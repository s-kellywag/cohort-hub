-- ============================================================================
-- Cohort Hub — class-timeslot switching (F1 ⇄ F2).
-- ============================================================================
-- Members request to attend the other timeslot for a specific class day; admins
-- approve. Per-student allowance (per subject) and per-class directional caps,
-- both admin-configurable. A pending request consumes allowance + a class place.
-- The whole feature sits behind the /switches page flag (off by default).
--
-- Zoom links are per-lecture and SENSITIVE: only an approved switcher should see
-- the link for the session they're joining. So class_days (which holds the
-- links) is admin-only at the RLS layer; members read a zoom-free view, and an
-- approved member's link is resolved server-side. Idempotent; safe to re-run.
-- ============================================================================

-- ---- Per-subject switching config ----
alter table public.subjects add column if not exists switch_enabled       boolean not null default false;
alter table public.subjects add column if not exists switches_per_student  int     not null default 2;

-- ---- Each member's section, per subject (F1/F2 can differ by module) ----
create table if not exists public.member_sections (
  member_id  uuid not null references public.members (id)  on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  section    text not null check (section in ('F1', 'F2')),
  primary key (member_id, subject_id)
);

-- ---- Class days: a date with an earlier (F1/"Session 1") and later (F2/"Session 3") slot ----
create table if not exists public.class_days (
  id               uuid primary key default gen_random_uuid(),
  subject_id       uuid not null references public.subjects (id) on delete cascade,
  date             date not null,
  earlier_cap      int  not null default 2,   -- max switchers INTO the earlier (F1) slot
  later_cap        int  not null default 2,   -- max switchers INTO the later (F2) slot
  earlier_zoom_url text,
  later_zoom_url   text,
  created_at       timestamptz not null default now(),
  unique (subject_id, date)
);
create index if not exists class_days_subject_idx on public.class_days (subject_id);

-- ---- Switch requests ----
create table if not exists public.switch_requests (
  id           uuid primary key default gen_random_uuid(),
  member_id    uuid not null references public.members (id)    on delete cascade,
  class_day_id uuid not null references public.class_days (id) on delete cascade,
  from_section text not null check (from_section in ('F1', 'F2')),
  to_section   text not null check (to_section   in ('F1', 'F2')),
  status       text not null default 'pending'
                 check (status in ('pending', 'approved', 'denied', 'cancelled')),
  decided_by   uuid references public.members (id) on delete set null,
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index if not exists switch_requests_class_day_idx on public.switch_requests (class_day_id);
create index if not exists switch_requests_member_idx    on public.switch_requests (member_id);
-- At most one *active* (pending/approved) request per member per class day.
create unique index if not exists switch_requests_one_active
  on public.switch_requests (member_id, class_day_id)
  where status in ('pending', 'approved');

-- ---- Guard: non-admins may only CANCEL their own pending request ----
create or replace function public.guard_switch_request_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    if old.status <> 'pending' or new.status <> 'cancelled' then
      raise exception 'members may only cancel a pending switch request';
    end if;
    new.member_id    := old.member_id;
    new.class_day_id := old.class_day_id;
    new.from_section := old.from_section;
    new.to_section   := old.to_section;
    new.decided_by   := old.decided_by;
    new.decided_at   := old.decided_at;
    new.created_at   := old.created_at;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_switch_request_update_trigger on public.switch_requests;
create trigger guard_switch_request_update_trigger
  before update on public.switch_requests
  for each row execute function public.guard_switch_request_update();

-- ---- RLS ----
alter table public.member_sections  enable row level security;
alter table public.class_days       enable row level security;
alter table public.switch_requests  enable row level security;

-- member_sections: a member reads their own; admins read/write all.
drop policy if exists member_sections_select on public.member_sections;
create policy member_sections_select on public.member_sections
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists member_sections_admin_write on public.member_sections;
create policy member_sections_admin_write on public.member_sections
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- class_days: admin-only at the table level (protects zoom links + caps);
-- members read the zoom-free view below.
drop policy if exists class_days_admin_all on public.class_days;
create policy class_days_admin_all on public.class_days
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- switch_requests: a member reads/creates their own; admins read all; updates
-- gated by the guard trigger above.
drop policy if exists switch_requests_select on public.switch_requests;
create policy switch_requests_select on public.switch_requests
  for select to authenticated using (member_id = auth.uid() or public.is_admin());
drop policy if exists switch_requests_insert on public.switch_requests;
create policy switch_requests_insert on public.switch_requests
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists switch_requests_update on public.switch_requests;
create policy switch_requests_update on public.switch_requests
  for update to authenticated
  using (member_id = auth.uid() or public.is_admin())
  with check (member_id = auth.uid() or public.is_admin());
drop policy if exists switch_requests_admin_delete on public.switch_requests;
create policy switch_requests_admin_delete on public.switch_requests
  for delete to authenticated using (public.is_admin());

-- Member-visible class days WITHOUT zoom links (drop+create so a re-run reshapes).
drop view if exists public.class_days_member;
create view public.class_days_member
with (security_invoker = off) as
  select id, subject_id, date, earlier_cap, later_cap
  from public.class_days
  where public.is_member();
revoke all on public.class_days_member from anon;
grant select on public.class_days_member to authenticated;

grant select, insert, update, delete
  on public.member_sections, public.class_days, public.switch_requests
  to authenticated;
grant all privileges
  on public.member_sections, public.class_days, public.switch_requests
  to service_role;

-- Hide the feature until it's switched on (admins always see it).
insert into public.feature_flags (key, enabled) values ('/switches', false)
  on conflict (key) do nothing;

-- Configurable cutoff anchor: the earlier session's local start time (the 24h
-- deadline is measured from this). tz is Europe/Paris in app code.
insert into public.app_config (key, value) values ('SWITCH_EARLIER_START', '09:00')
  on conflict (key) do nothing;
