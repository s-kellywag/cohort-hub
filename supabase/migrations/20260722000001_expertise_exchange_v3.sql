-- ============================================================================
-- Cohort Hub — Expertise Exchange v3 (session booking redesign).
-- ============================================================================
-- Follow-up to 20260721000023/24. Makes the session lifecycle first-class:
--   1. Ranked voting — a vote becomes a PREFERENCE (⭐2 / 〰️1 / ⛔0), not a
--      boolean. exchange_votes.preference. Candidate dates can be withdrawn
--      (exchange_dates.withdrawn_at) without losing votes.
--   2. Voting deadline — one optional "voting closes at" per box, in its own
--      table (exchange_polls) so an expert can set it WITHOUT gaining UPDATE on
--      exchange_boxes (any member can self-declare expert, and boxes are rename-
--      /delete-locked to admins — see 23's security model).
--   3. Session lifecycle — exchange_sessions gains an explicit status
--      (confirmed/cancelled), a SEQUENCE counter (iCalendar), and cancel/
--      reschedule bookkeeping. Cancel is a SOFT state (row never deleted), so the
--      topic/box/materials/attendees survive. confirmed_by pins the .ics
--      ORGANIZER across reschedules.
--   4. Audit — append-only exchange_session_log records the full history the
--      single session row can't hold.
--
-- Backfill is entirely via column defaults (no data scripts): existing votes
-- meant "yes" → preference 2; existing sessions were confirmed → status
-- 'confirmed', sequence 0. The log starts empty; the live session row stays
-- authoritative for current state.
--
-- Idempotent and safe to re-run:
--   * 42P16 (view reshape): no views are created or altered here.
--   * 42703 (dropped column): every backfill/policy references only columns this
--     migration creates or that already exist post-v2 (meeting_url, not the
--     renamed-away zoom_link). All ops are add-column/create-table/create-index
--     "if not exists"; no drop, no delete, no alter type.
-- ============================================================================

-- ---- 1. Ranked voting ----
-- A vote is now a preference: 2 = ⭐ works/preferred, 1 = 〰️ if needed, 0 = ⛔ can't.
-- Existing rows meant a plain "yes" → default 2 preserves them exactly.
alter table public.exchange_votes
  add column if not exists preference smallint not null default 2
    check (preference in (0, 1, 2));

-- Let a proposer (or admin) withdraw a candidate date without losing its votes.
alter table public.exchange_dates
  add column if not exists withdrawn_at timestamptz;

-- ---- 2. Voting deadline (one optional deadline per box) ----
create table if not exists public.exchange_polls (
  box_id             uuid primary key references public.exchange_boxes (id) on delete cascade,
  voting_deadline_at timestamptz,
  set_by             uuid references public.members (id),
  updated_at         timestamptz not null default now()
);

-- ---- 3. Session lifecycle ----
alter table public.exchange_sessions
  add column if not exists status text not null default 'confirmed'
    check (status in ('confirmed', 'cancelled'));
alter table public.exchange_sessions
  add column if not exists sequence integer not null default 0;
alter table public.exchange_sessions
  add column if not exists cancelled_at timestamptz;
alter table public.exchange_sessions
  add column if not exists cancelled_by uuid references public.members (id);
alter table public.exchange_sessions
  add column if not exists cancel_reason text;
alter table public.exchange_sessions
  add column if not exists rescheduled_from_date_id uuid references public.exchange_dates (id);

-- ---- 4. Append-only audit log ----
create table if not exists public.exchange_session_log (
  id               uuid primary key default gen_random_uuid(),
  box_id           uuid not null references public.exchange_boxes (id) on delete cascade,
  action           text not null check (action in ('confirmed', 'rescheduled', 'cancelled', 'rebooked')),
  from_date_id     uuid references public.exchange_dates (id),
  to_date_id       uuid references public.exchange_dates (id),
  meeting_platform text,
  meeting_url      text,
  actor_id         uuid references public.members (id),
  reason           text,
  sequence         integer not null,
  created_at       timestamptz not null default now()
);
create index if not exists exchange_session_log_box_idx
  on public.exchange_session_log (box_id, created_at);

-- ---- RLS ----
alter table public.exchange_polls        enable row level security;
alter table public.exchange_session_log  enable row level security;

-- votes: ranked voting edits `preference` via upsert, so an UPDATE path now
-- exists — v1 only had insert/delete, which would block the upsert's UPDATE.
drop policy if exists exchange_votes_update on public.exchange_votes;
create policy exchange_votes_update on public.exchange_votes
  for update to authenticated
  using (member_id = auth.uid())
  with check (member_id = auth.uid());

-- dates: allow the proposer (or admin) to withdraw/restore a candidate. v1 had
-- no update policy at all, so this is required for withdraw to work.
drop policy if exists exchange_dates_update on public.exchange_dates;
create policy exchange_dates_update on public.exchange_dates
  for update to authenticated
  using (proposed_by = auth.uid() or public.is_admin())
  with check (proposed_by = auth.uid() or public.is_admin());

-- polls: members read; an expert of the box (or admin) may write — mirrors the
-- exchange_sessions_write policy so the deadline is expert-owned, NOT box-owned.
drop policy if exists exchange_polls_select on public.exchange_polls;
create policy exchange_polls_select on public.exchange_polls
  for select to authenticated using (public.is_member());
drop policy if exists exchange_polls_write on public.exchange_polls;
create policy exchange_polls_write on public.exchange_polls
  for all to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_polls.box_id and e.member_id = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_polls.box_id and e.member_id = auth.uid()
    )
  );

-- session log: members read; an expert of the box (or admin) may append. No
-- update/delete policy — the log is append-only.
drop policy if exists exchange_session_log_select on public.exchange_session_log;
create policy exchange_session_log_select on public.exchange_session_log
  for select to authenticated using (public.is_member());
drop policy if exists exchange_session_log_insert on public.exchange_session_log;
create policy exchange_session_log_insert on public.exchange_session_log
  for insert to authenticated
  with check (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_session_log.box_id and e.member_id = auth.uid()
    )
  );

-- ---- Grants (explicit, mirrors 23's grants) ----
grant select, insert, update, delete on public.exchange_polls to authenticated;
grant all privileges on public.exchange_polls to service_role;
grant select, insert on public.exchange_session_log to authenticated;
grant all privileges on public.exchange_session_log to service_role;
