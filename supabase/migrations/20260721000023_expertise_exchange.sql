-- ============================================================================
-- Cohort Hub — Expertise Exchange (peer-to-peer session scheduler).
-- ============================================================================
-- Members declare themselves experts in topic "boxes" (or study squads), other
-- members register to attend, experts propose candidate dates, everyone votes,
-- and an expert confirms a winning date + Zoom link. Net-new feature, ported
-- from a Google Apps Script prototype (see intake/expertise-exchange/HANDOFF.md).
--
-- Security model (see HANDOFF §4.5 integrity rules + §8 locked decisions):
--   * boxes:   members read; a member creates their own (created_by = self) or
--              admin; only admins rename/delete (update/delete admin-only).
--   * experts/attendees: members read; you add only yourself (member_id = self);
--              you remove only yourself, or admin (self un-declare / self-cancel).
--   * dates:   members read; the proposer creates their own; only admins delete
--              (no member withdraw in v1).
--   * votes:   members read ALL voter identities (deliberately public); you
--              insert/delete only your own (toggle).
--   * sessions: members read; an EXPERT of that box (or admin) may write. One
--              session per box (box_id is the PK; upsert overwrites).
-- Idempotent and safe to re-run.
-- ============================================================================

-- ---- Tables ----
create table if not exists public.exchange_boxes (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  kind        text not null default 'expertise'
                check (kind in ('expertise', 'squad')),
  created_by  uuid references public.members (id),
  created_at  timestamptz not null default now()
);
-- Unique on the box name, case-insensitive.
create unique index if not exists exchange_boxes_name_key
  on public.exchange_boxes (lower(name));

create table if not exists public.exchange_experts (
  box_id     uuid not null references public.exchange_boxes (id) on delete cascade,
  member_id  uuid not null references public.members (id)        on delete cascade,
  created_at timestamptz not null default now(),
  primary key (box_id, member_id)
);
create index if not exists exchange_experts_member_idx
  on public.exchange_experts (member_id);

create table if not exists public.exchange_attendees (
  box_id     uuid not null references public.exchange_boxes (id) on delete cascade,
  member_id  uuid not null references public.members (id)        on delete cascade,
  created_at timestamptz not null default now(),
  primary key (box_id, member_id)
);
create index if not exists exchange_attendees_member_idx
  on public.exchange_attendees (member_id);

create table if not exists public.exchange_dates (
  id            uuid primary key default gen_random_uuid(),
  box_id        uuid not null references public.exchange_boxes (id) on delete cascade,
  starts_at     timestamptz not null,
  proposed_zone text not null,
  proposed_by   uuid references public.members (id),
  created_at    timestamptz not null default now(),
  unique (box_id, starts_at)
);
create index if not exists exchange_dates_box_idx
  on public.exchange_dates (box_id);

create table if not exists public.exchange_votes (
  date_id    uuid not null references public.exchange_dates (id) on delete cascade,
  member_id  uuid not null references public.members (id)        on delete cascade,
  created_at timestamptz not null default now(),
  primary key (date_id, member_id)
);
create index if not exists exchange_votes_member_idx
  on public.exchange_votes (member_id);

create table if not exists public.exchange_sessions (
  box_id            uuid primary key references public.exchange_boxes (id) on delete cascade,
  confirmed_date_id uuid references public.exchange_dates (id),
  zoom_link         text not null check (zoom_link ~ '^https://'),
  confirmed_by      uuid references public.members (id),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists exchange_sessions_confirmed_date_idx
  on public.exchange_sessions (confirmed_date_id);

-- ---- RLS ----
alter table public.exchange_boxes     enable row level security;
alter table public.exchange_experts   enable row level security;
alter table public.exchange_attendees enable row level security;
alter table public.exchange_dates     enable row level security;
alter table public.exchange_votes     enable row level security;
alter table public.exchange_sessions  enable row level security;

-- boxes: members read; a member creates their own or admin; admins rename/delete.
drop policy if exists exchange_boxes_select on public.exchange_boxes;
create policy exchange_boxes_select on public.exchange_boxes
  for select to authenticated using (public.is_member());
drop policy if exists exchange_boxes_insert on public.exchange_boxes;
create policy exchange_boxes_insert on public.exchange_boxes
  for insert to authenticated
  with check (public.is_member() and (created_by = auth.uid() or public.is_admin()));
drop policy if exists exchange_boxes_admin_update on public.exchange_boxes;
create policy exchange_boxes_admin_update on public.exchange_boxes
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists exchange_boxes_admin_delete on public.exchange_boxes;
create policy exchange_boxes_admin_delete on public.exchange_boxes
  for delete to authenticated using (public.is_admin());

-- experts: members read; add only yourself; remove only yourself (or admin).
drop policy if exists exchange_experts_select on public.exchange_experts;
create policy exchange_experts_select on public.exchange_experts
  for select to authenticated using (public.is_member());
drop policy if exists exchange_experts_insert on public.exchange_experts;
create policy exchange_experts_insert on public.exchange_experts
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists exchange_experts_delete on public.exchange_experts;
create policy exchange_experts_delete on public.exchange_experts
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

-- attendees: members read; add only yourself; remove only yourself (or admin).
drop policy if exists exchange_attendees_select on public.exchange_attendees;
create policy exchange_attendees_select on public.exchange_attendees
  for select to authenticated using (public.is_member());
drop policy if exists exchange_attendees_insert on public.exchange_attendees;
create policy exchange_attendees_insert on public.exchange_attendees
  for insert to authenticated with check (public.is_member() and member_id = auth.uid());
drop policy if exists exchange_attendees_delete on public.exchange_attendees;
create policy exchange_attendees_delete on public.exchange_attendees
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

-- dates: members read; the proposer creates their own; only admins delete.
drop policy if exists exchange_dates_select on public.exchange_dates;
create policy exchange_dates_select on public.exchange_dates
  for select to authenticated using (public.is_member());
drop policy if exists exchange_dates_insert on public.exchange_dates;
create policy exchange_dates_insert on public.exchange_dates
  for insert to authenticated with check (proposed_by = auth.uid() and public.is_member());
drop policy if exists exchange_dates_admin_delete on public.exchange_dates;
create policy exchange_dates_admin_delete on public.exchange_dates
  for delete to authenticated using (public.is_admin());

-- votes: members read all voter identities (deliberately public); insert/delete
-- only your own (toggle).
drop policy if exists exchange_votes_select on public.exchange_votes;
create policy exchange_votes_select on public.exchange_votes
  for select to authenticated using (public.is_member());
drop policy if exists exchange_votes_insert on public.exchange_votes;
create policy exchange_votes_insert on public.exchange_votes
  for insert to authenticated with check (member_id = auth.uid());
drop policy if exists exchange_votes_delete on public.exchange_votes;
create policy exchange_votes_delete on public.exchange_votes
  for delete to authenticated using (member_id = auth.uid());

-- sessions: members read; an expert of the box (or admin) may write.
drop policy if exists exchange_sessions_select on public.exchange_sessions;
create policy exchange_sessions_select on public.exchange_sessions
  for select to authenticated using (public.is_member());
drop policy if exists exchange_sessions_write on public.exchange_sessions;
create policy exchange_sessions_write on public.exchange_sessions
  for all to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_sessions.box_id and e.member_id = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_sessions.box_id and e.member_id = auth.uid()
    )
  );

-- ---- Grants (explicit, mirrors role_grants migration) ----
grant select, insert, update, delete
  on public.exchange_boxes, public.exchange_experts, public.exchange_attendees,
     public.exchange_dates, public.exchange_votes, public.exchange_sessions
  to authenticated;
grant all privileges
  on public.exchange_boxes, public.exchange_experts, public.exchange_attendees,
     public.exchange_dates, public.exchange_votes, public.exchange_sessions
  to service_role;

-- ---- Seed the 7 default expertise boxes (real content, should ship) ----
-- created_by is null (system-seeded). Idempotent per name (case-insensitive)
-- so a re-run never duplicates and never clobbers a member-created box.
insert into public.exchange_boxes (name, kind, created_by)
select v.name, 'expertise', null
from (values
  ('Investment Finance / Private Equity'),
  ('Banking Industry'),
  ('Governance & Regulations / Legal'),
  ('Business Venture / Entrepreneurs'),
  ('Medical / Pharma'),
  ('Marketing'),
  ('Politics & Government')
) as v(name)
where not exists (
  select 1 from public.exchange_boxes b where lower(b.name) = lower(v.name)
);

-- Hide the feature until it's switched on (admins always see it).
insert into public.feature_flags (key, enabled) values ('/expertise-exchange', false)
  on conflict (key) do nothing;
