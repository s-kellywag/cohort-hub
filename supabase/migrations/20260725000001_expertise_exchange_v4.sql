-- ============================================================================
-- Cohort Hub — Expertise Exchange v4 (topics & sessions).
-- ============================================================================
-- Follow-up to 20260721000023/24 + 20260722000001. Re-frames a "box" from
-- *one topic = one session* into *one topic (a standing circle) = many sessions
-- over time*. 
--
--   1. Sessions become plural — exchange_sessions gains its own `id` and the PK
--      moves from (box_id) to (id); box_id becomes a plain indexed FK. This is
--      the ONE non-additive step in the whole repo's migration history, so it
--      lives in a catalog-checking DO block (below).
--   2. Session `mode` (voted/fixed/logged) + optional `location`, and
--      meeting_url becomes NULLABLE (in-person sessions / "link to follow").
--      `status` keeps its v3 'confirmed'|'cancelled' domain — the app treats
--      confirmed as "scheduled" and derives "completed" from the start time —
--      so no check-constraint churn.
--   3. exchange_dates / exchange_votes gain `session_id` so each new session
--      runs a fresh vote without the previous round's votes bleeding in.
--      Null session_id on a date = "candidate for this topic's NEXT session".
--   4. exchange_session_rsvps — per-session RSVP (headcount + invite list),
--      split out from exchange_attendees, which is re-labeled "followers"
--      (topic-level interest + notifications) with no schema change.
--   5. Topic-level extras: exchange_boxes.archived_at/archived_by (soft delete)
--      and a tiny exchange_box_meta side-table for the per-topic WhatsApp link.
--   6. resources gains exchange_session_id (materials filed under a session)
--      and a fixed `kind` tag (slides/reading/recording/notes/exam_prep/other).
--
-- Security model (unchanged trust boundaries — see 23's header):
--   * exchange_boxes UPDATE is NOT widened to experts. Experts write their data
--     in their own tables (exchange_sessions, exchange_polls, exchange_box_meta).
--   * archived_at/archived_by are written under a second, scoped UPDATE policy
--     `using (created_by = auth.uid() or is_admin())`. Postgres RLS cannot
--     restrict WHICH columns an UPDATE touches, so this does let a box's own
--     creator rename their own box. That is deliberate and bounded: the seven
--     seeded boxes have created_by = null, and `null = auth.uid()` is NULL (not
--     true), so seeded/other-owned topics stay rename- and delete-locked to
--     admins exactly as before.
--   * rsvps: members read; you insert/delete only your own row.
--   * box_meta: members read; an expert of that box (or admin) writes —
--     mirrors exchange_polls.
--
-- Idempotent and safe to re-run:
--   * The PK reshape (§1) is wrapped in a DO block that inspects pg_constraint
--     and only acts while the PK is still (box_id). A second run is a no-op.
--     No other table has an FK to exchange_sessions, so dropping the old PK has
--     no dependents.
--   * 42P16 (view reshape): no views are created or altered here, and no view
--     depends on exchange_sessions / exchange_dates / exchange_votes / resources.
--   * 42703 (dropped column): every statement references only columns that
--     exist post-v3 or that this migration creates. Nothing is dropped or
--     renamed; `alter column ... drop not null` is a no-op on a second run.
--   * The dates backfill (§6) is fenced behind a one-shot app_config marker
--     (EXCHANGE_V4_BACKFILL_DONE). Without that fence a later re-run would
--     sweep freshly-proposed "next session" candidate dates (session_id null,
--     which is a MEANINGFUL state post-v4) onto an existing session.
-- ============================================================================

-- ---- 1. Sessions become plural: surrogate id, PK moves off box_id ----
alter table public.exchange_sessions
  add column if not exists id uuid not null default gen_random_uuid();

do $$
declare
  pk_name text;
  pk_cols text[];
begin
  select c.conname,
         (select array_agg(a.attname::text order by a.attnum)
            from pg_attribute a
           where a.attrelid = c.conrelid and a.attnum = any(c.conkey))
    into pk_name, pk_cols
    from pg_constraint c
   where c.conrelid = 'public.exchange_sessions'::regclass
     and c.contype = 'p';

  if pk_name is null then
    -- No PK at all (shouldn't happen, but don't leave the table without one).
    alter table public.exchange_sessions add primary key (id);
  elsif pk_cols = array['box_id'] then
    -- Still the v1..v3 shape — swap it. Already-swapped tables fall through.
    execute format('alter table public.exchange_sessions drop constraint %I', pk_name);
    alter table public.exchange_sessions add primary key (id);
  end if;
end $$;

-- box_id is now a plain FK (many sessions per box). Keep it NOT NULL + indexed
-- — the dropped PK took its implicit index with it.
create index if not exists exchange_sessions_box_idx
  on public.exchange_sessions (box_id);

-- ---- 2. Session mode + optional link/location ----
alter table public.exchange_sessions
  add column if not exists mode text not null default 'voted'
    check (mode in ('voted', 'fixed', 'logged'));
alter table public.exchange_sessions
  add column if not exists location text;

-- In-person sessions and "link to follow" both need a null meeting_url. The
-- inherited `~ '^https://'` CHECK still holds: a CHECK is satisfied when it
-- evaluates to NULL, so null links pass and non-null links stay validated.
-- meeting_platform stays NOT NULL (defaults to 'zoom'); the UI offers 'other'.
alter table public.exchange_sessions alter column meeting_url drop not null;

-- ---- 3. Dates & votes scoped to a session ----
alter table public.exchange_dates
  add column if not exists session_id uuid
    references public.exchange_sessions (id) on delete cascade;
create index if not exists exchange_dates_session_idx
  on public.exchange_dates (session_id);

-- Votes follow their date, so no FK here — this is a denormalized copy of
-- exchange_dates.session_id purely for cheap per-session tallies. It is kept
-- true by the self-healing backfill at the bottom of this file.
alter table public.exchange_votes
  add column if not exists session_id uuid;
create index if not exists exchange_votes_session_idx
  on public.exchange_votes (session_id);

-- ---- 4. Per-session RSVP ----
-- Distinct from exchange_attendees (now "followers", topic-level interest).
-- RSVPs drive the per-session headcount and the calendar-invite recipient list.
create table if not exists public.exchange_session_rsvps (
  session_id uuid not null references public.exchange_sessions (id) on delete cascade,
  member_id  uuid not null references public.members (id)           on delete cascade,
  created_at timestamptz not null default now(),
  primary key (session_id, member_id)
);
create index if not exists exchange_session_rsvps_member_idx
  on public.exchange_session_rsvps (member_id);

-- ---- 5. Topic-level: archive (on the box) + WhatsApp (side-table) ----
alter table public.exchange_boxes
  add column if not exists archived_at timestamptz;
alter table public.exchange_boxes
  add column if not exists archived_by uuid references public.members (id);

-- whatsapp_url lives HERE, not on exchange_boxes: any member can self-declare
-- expert of any box, and experts must be able to set the group chat link
-- without gaining UPDATE on exchange_boxes (which would let them rename seeded
-- topics). Mirrors exchange_polls exactly.
create table if not exists public.exchange_box_meta (
  box_id       uuid primary key references public.exchange_boxes (id) on delete cascade,
  whatsapp_url text,
  set_by       uuid references public.members (id),
  updated_at   timestamptz not null default now()
);

-- ---- 6. Materials per session + a fixed kind tag ----
alter table public.resources
  add column if not exists exchange_session_id uuid
    references public.exchange_sessions (id) on delete set null;
create index if not exists resources_exchange_session_idx
  on public.resources (exchange_session_id);

-- Intra-subject grouping without folders. Set at insert; no UPDATE path is
-- introduced, so RLS is unchanged. Existing rows default to 'other', which
-- degrades to today's flat list. drop+add so a re-run is clean.
alter table public.resources add column if not exists kind text not null default 'other';
alter table public.resources drop constraint if exists resources_kind_check;
alter table public.resources
  add constraint resources_kind_check
  check (kind in ('slides', 'reading', 'recording', 'notes', 'exam_prep', 'other'));

-- ---- RLS ----
alter table public.exchange_session_rsvps enable row level security;
alter table public.exchange_box_meta      enable row level security;

-- rsvps: members read the going-list (deliberately public, like votes);
-- you add/remove only yourself. No update path — the row has no payload.
drop policy if exists exchange_session_rsvps_select on public.exchange_session_rsvps;
create policy exchange_session_rsvps_select on public.exchange_session_rsvps
  for select to authenticated using (public.is_member());
drop policy if exists exchange_session_rsvps_insert on public.exchange_session_rsvps;
create policy exchange_session_rsvps_insert on public.exchange_session_rsvps
  for insert to authenticated
  with check (public.is_member() and member_id = auth.uid());
drop policy if exists exchange_session_rsvps_delete on public.exchange_session_rsvps;
create policy exchange_session_rsvps_delete on public.exchange_session_rsvps
  for delete to authenticated using (member_id = auth.uid() or public.is_admin());

-- box_meta: members read; an expert of the box (or admin) may write.
drop policy if exists exchange_box_meta_select on public.exchange_box_meta;
create policy exchange_box_meta_select on public.exchange_box_meta
  for select to authenticated using (public.is_member());
drop policy if exists exchange_box_meta_write on public.exchange_box_meta;
create policy exchange_box_meta_write on public.exchange_box_meta
  for all to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_box_meta.box_id and e.member_id = auth.uid()
    )
  )
  with check (
    public.is_admin()
    or exists (
      select 1 from public.exchange_experts e
      where e.box_id = exchange_box_meta.box_id and e.member_id = auth.uid()
    )
  );

-- boxes: a SECOND, scoped UPDATE policy so a topic's own creator can archive
-- and restore it. Permissive policies OR together, so this sits alongside
-- exchange_boxes_admin_update rather than replacing it. Seeded boxes have
-- created_by = null and stay admin-only (null = auth.uid() is NULL, not true).
-- Experts are deliberately NOT included here.
drop policy if exists exchange_boxes_owner_update on public.exchange_boxes;
create policy exchange_boxes_owner_update on public.exchange_boxes
  for update to authenticated
  using (created_by = auth.uid() or public.is_admin())
  with check (created_by = auth.uid() or public.is_admin());

-- ---- Grants (explicit, mirrors 23/24's grants) ----
grant select, insert, delete on public.exchange_session_rsvps to authenticated;
grant all privileges on public.exchange_session_rsvps to service_role;
grant select, insert, update, delete on public.exchange_box_meta to authenticated;
grant all privileges on public.exchange_box_meta to service_role;

-- ---- Backfill ----
-- One-shot: attach each box's pre-v4 dates to that box's single pre-v4 session.
-- Boxes with dates but no session row keep session_id null — post-v4 that means
-- "candidate for the next session", which is why this must not run twice.
do $$
begin
  if not exists (
    select 1 from public.app_config where key = 'EXCHANGE_V4_BACKFILL_DONE'
  ) then
    update public.exchange_dates d
       set session_id = s.id
      from public.exchange_sessions s
     where s.box_id = d.box_id
       and d.session_id is null;

    insert into public.app_config (key, value)
    values ('EXCHANGE_V4_BACKFILL_DONE', now()::text)
    on conflict (key) do nothing;
  end if;
end $$;

-- Votes always belong to their date's session, so this one is self-healing and
-- safe to re-run unconditionally (it only ever fills nulls from the date).
update public.exchange_votes v
   set session_id = d.session_id
  from public.exchange_dates d
 where d.id = v.date_id
   and v.session_id is null
   and d.session_id is not null;

-- RSVPs intentionally start empty: existing followers (exchange_attendees) are
-- NOT auto-RSVP'd. They keep getting notifications; RSVP is opt-in going
-- forward, and the UI calls the change out once.
