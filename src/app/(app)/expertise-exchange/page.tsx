import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import {
  groupBySubject,
  selectWinningSlot,
  sessionPhase,
  splitSessionTimeline,
  splitTopics,
  type SlotCandidate,
} from "@/lib/expertise-exchange";
import { splitArchived } from "@/lib/expertise-exchange-archive";
import { nextSessionChip, sortTopicsBySoonestSession } from "@/lib/expertise-exchange-ui";
import type {
  CohortMemberRow,
  ExchangeBoxRow,
  ExchangeBoxMetaRow,
  ExchangeMembershipRow,
  ExchangeDateRow,
  ExchangeVoteRow,
  ExchangeSessionRow,
  ExchangeSessionRsvpRow,
  ExchangePollRow,
  ResourceRow,
  SubjectRow,
} from "@/lib/db/types";
import { DismissibleHint } from "../DismissibleHint";
import { CreateToolbar, type SubjectOption } from "./CreateToolbar";
import { type BoxVM, type MaterialVM } from "./BoxCard";
import { TopicTabs } from "./TopicTabs";
import type { DateVM, SessionVM } from "./SessionTimeline";

export const metadata = { title: "Expertise Exchange" };

/** Strip the prototype's legacy "Study Squad: " name prefix for display. */
function stripSquadPrefix(name: string): string {
  return name.replace(/^\s*study squad:\s*/i, "").trim() || name;
}

export default async function ExpertiseExchangePage() {
  const me = await requirePageEnabled("/expertise-exchange");
  const isAdmin = me.role === "admin";
  const supabase = await createClient();

  // Fetch everything in parallel (empty-safe — RLS scopes reads to members).
  const [
    boxesRes,
    expertsRes,
    attendeesRes,
    datesRes,
    votesRes,
    sessionsRes,
    rsvpsRes,
    pollsRes,
    metaRes,
    membersRes,
    subjectsRes,
    materialsRes,
  ] = await Promise.all([
    supabase
      .from("exchange_boxes")
      .select("id, name, kind, subject_id, created_by, created_at, archived_at, archived_by"),
    supabase.from("exchange_experts").select("box_id, member_id, created_at"),
    supabase.from("exchange_attendees").select("box_id, member_id, created_at"),
    supabase
      .from("exchange_dates")
      .select(
        "id, box_id, session_id, starts_at, proposed_zone, proposed_by, withdrawn_at, created_at",
      ),
    supabase.from("exchange_votes").select("date_id, member_id, preference, created_at"),
    supabase
      .from("exchange_sessions")
      .select(
        "id, box_id, mode, confirmed_date_id, meeting_platform, meeting_url, location, confirmed_by, status, sequence, cancelled_at, cancelled_by, cancel_reason, rescheduled_from_date_id, created_at, updated_at",
      ),
    supabase.from("exchange_session_rsvps").select("session_id, member_id, created_at"),
    supabase.from("exchange_polls").select("box_id, voting_deadline_at, set_by, updated_at"),
    supabase.from("exchange_box_meta").select("box_id, whatsapp_url"),
    supabase.from("cohort_members").select("id, name"),
    supabase.from("subjects").select("id, name, code, created_at").order("name"),
    supabase
      .from("resources")
      .select("id, title, url, exchange_box_id, exchange_session_id, uploaded_by")
      .not("exchange_box_id", "is", null),
  ]);

  const boxes = (boxesRes.data ?? []) as ExchangeBoxRow[];
  const experts = (expertsRes.data ?? []) as ExchangeMembershipRow[];
  const attendees = (attendeesRes.data ?? []) as ExchangeMembershipRow[];
  const dates = (datesRes.data ?? []) as ExchangeDateRow[];
  const votes = (votesRes.data ?? []) as ExchangeVoteRow[];
  const sessions = (sessionsRes.data ?? []) as ExchangeSessionRow[];
  const rsvps = (rsvpsRes.data ?? []) as ExchangeSessionRsvpRow[];
  const polls = (pollsRes.data ?? []) as ExchangePollRow[];
  const boxMeta = (metaRes.data ?? []) as Pick<ExchangeBoxMetaRow, "box_id" | "whatsapp_url">[];
  const members = (membersRes.data ?? []) as Pick<CohortMemberRow, "id" | "name">[];
  const subjects = (subjectsRes.data ?? []) as SubjectRow[];
  const materials = (materialsRes.data ?? []) as Pick<
    ResourceRow,
    "id" | "title" | "url" | "exchange_box_id" | "exchange_session_id" | "uploaded_by"
  >[];

  const nameById = new Map(members.map((m) => [m.id, m.name?.trim() || "Unnamed member"]));
  const nameOf = (id: string | null) => (id ? nameById.get(id) ?? "Unnamed member" : "Unknown");
  const subjectNameById = new Map(subjects.map((s) => [s.id, s.name]));

  const dateById = new Map(dates.map((d) => [d.id, d]));
  const pollByBox = new Map(polls.map((p) => [p.box_id, p]));
  // The per-topic group chat (v4 §5.4) lives in its own expert-writable table.
  const whatsappByBox = new Map(boxMeta.map((m) => [m.box_id, m.whatsapp_url]));

  // Sessions grouped by topic — a topic is a standing circle with many over time.
  const sessionsByBox = new Map<string, ExchangeSessionRow[]>();
  for (const s of sessions) {
    const list = sessionsByBox.get(s.box_id) ?? [];
    list.push(s);
    sessionsByBox.set(s.box_id, list);
  }

  // RSVPs are per-session (v4): they drive the headcount, the "who's going"
  // list, and — server-side — who actually receives the calendar invite.
  const rsvpNamesBySession = new Map<string, string[]>();
  const myRsvpSessions = new Set<string>();
  for (const r of rsvps) {
    const list = rsvpNamesBySession.get(r.session_id) ?? [];
    list.push(nameById.get(r.member_id) ?? "Unnamed member");
    rsvpNamesBySession.set(r.session_id, list);
    if (r.member_id === me.id) myRsvpSessions.add(r.session_id);
  }
  for (const list of rsvpNamesBySession.values()) list.sort((a, b) => a.localeCompare(b));

  // Votes: collect every cast preference per date + my own preference per date.
  const prefsByDate = new Map<string, number[]>();
  const myPrefByDate = new Map<string, 0 | 1 | 2>();
  for (const v of votes) {
    const list = prefsByDate.get(v.date_id) ?? [];
    list.push(v.preference);
    prefsByDate.set(v.date_id, list);
    if (v.member_id === me.id) myPrefByDate.set(v.date_id, v.preference);
  }

  // Dates grouped by box, sorted chronologically.
  const datesByBox = new Map<string, ExchangeDateRow[]>();
  for (const d of dates) {
    const list = datesByBox.get(d.box_id) ?? [];
    list.push(d);
    datesByBox.set(d.box_id, list);
  }
  for (const list of datesByBox.values()) {
    list.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  }

  // Materials (recording/slide links) grouped by box, and by session where filed.
  const materialsByBox = new Map<string, MaterialVM[]>();
  const materialsBySession = new Map<string, MaterialVM[]>();
  for (const m of materials) {
    if (!m.exchange_box_id) continue;
    const vm: MaterialVM = {
      id: m.id,
      title: m.title,
      url: m.url ?? "#",
      canRemove: isAdmin || m.uploaded_by === me.id,
    };
    const list = materialsByBox.get(m.exchange_box_id) ?? [];
    list.push(vm);
    materialsByBox.set(m.exchange_box_id, list);
    if (m.exchange_session_id) {
      const perSession = materialsBySession.get(m.exchange_session_id) ?? [];
      perSession.push(vm);
      materialsBySession.set(m.exchange_session_id, perSession);
    }
  }

  // The viewer's own profile timezone drives all date display (empty → the card
  // falls back to Europe/Paris). Members set it on /profile.
  const viewerZone = me.timezone ?? "";
  const nowMs = new Date().getTime();

  /** Score + shape a set of candidate dates into the vote rows the card renders. */
  const toDateVMs = (slate: ExchangeDateRow[]): { dates: DateVM[]; winnerId: string | null } => {
    const candidates: SlotCandidate[] = slate.map((d) => ({
      dateId: d.id,
      startsAt: d.starts_at,
      withdrawn: Boolean(d.withdrawn_at),
      preferences: prefsByDate.get(d.id) ?? [],
    }));
    const { winnerId, ranked } = selectWinningSlot(candidates);
    const tallyById = new Map(ranked.map((t) => [t.dateId, t]));
    const dates = slate.map((d) => {
      const t = tallyById.get(d.id);
      return {
        id: d.id,
        startsAt: d.starts_at,
        proposedZone: d.proposed_zone,
        proposedByName: nameOf(d.proposed_by),
        withdrawn: Boolean(d.withdrawn_at),
        canWithdraw: isAdmin || d.proposed_by === me.id,
        myPreference: myPrefByDate.get(d.id) ?? null,
        preferCount: t?.yesCount ?? 0,
        maybeCount: t ? t.attendableCount - t.yesCount : 0,
        cantCount: t?.vetoCount ?? 0,
        voteCount: t?.voteCount ?? 0,
        isRecommended: d.id === winnerId,
      };
    });
    return { dates, winnerId };
  };

  /**
   * Build the view model for one session: its own candidate slate (the dates
   * stamped with it, plus any still-unfiled ones when it's the topic's only
   * voting session), the ranked tallies over that slate, and its phase.
   */
  const sessionToVM = (
    s: ExchangeSessionRow,
    boxDates: ExchangeDateRow[],
    adoptsUnfiled: boolean,
  ): SessionVM => {
    const slate = boxDates.filter(
      (d) => d.session_id === s.id || (adoptsUnfiled && !d.session_id),
    );
    const { dates: slateVM, winnerId } = toDateVMs(slate);

    const confirmedDate = s.confirmed_date_id ? dateById.get(s.confirmed_date_id) : undefined;
    const startsAt = confirmedDate?.starts_at ?? null;
    const goingNames = rsvpNamesBySession.get(s.id) ?? [];
    return {
      id: s.id,
      mode: s.mode,
      // sessionPhase reads `starts_at` structurally — the slot lives on the
      // joined date row, so it's resolved here rather than on the session.
      phase: sessionPhase({ status: s.status, starts_at: startsAt }, nowMs),
      startsAt,
      proposedZone: confirmedDate?.proposed_zone ?? null,
      confirmedDateId: s.confirmed_date_id,
      platform: s.meeting_platform,
      meetingUrl: s.meeting_url,
      location: s.location,
      dates: slateVM,
      recommendedDateId: winnerId,
      cancelled:
        s.status === "cancelled"
          ? {
              byName: s.cancelled_by ? nameOf(s.cancelled_by) : "",
              at: s.cancelled_at,
              reason: s.cancel_reason,
            }
          : null,
      materials: materialsBySession.get(s.id) ?? [],
      goingNames,
      amGoing: myRsvpSessions.has(s.id),
    };
  };

  const toVM = (box: ExchangeBoxRow): BoxVM => {
    const boxExperts = experts.filter((e) => e.box_id === box.id);
    const boxAttendees = attendees.filter((a) => a.box_id === box.id);
    const boxDates = datesByBox.get(box.id) ?? [];
    const boxSessions = sessionsByBox.get(box.id) ?? [];

    // Unfiled candidate dates (session_id null — every pre-v4 date, plus any
    // proposed against the topic rather than a session) belong to the topic's
    // NEXT session. Exactly one live voting session adopts them, so they show
    // up somewhere without being double-counted across sessions.
    const votingSessions = boxSessions.filter(
      (s) => s.status === "confirmed" && !s.confirmed_date_id,
    );
    const adopterId =
      votingSessions.length > 0
        ? [...votingSessions].sort((a, b) =>
            a.created_at === b.created_at
              ? a.id.localeCompare(b.id)
              : Date.parse(a.created_at) - Date.parse(b.created_at),
          )[0].id
        : null;

    // Split on the raw rows (which carry the authoritative `status`), resolving
    // each one's start from its confirmed date, then map back to view models.
    const { live, past } = splitSessionTimeline(
      boxSessions.map((s) => ({
        id: s.id,
        status: s.status,
        starts_at: s.confirmed_date_id
          ? dateById.get(s.confirmed_date_id)?.starts_at ?? null
          : null,
      })),
      nowMs,
    );
    const vmById = new Map(
      boxSessions.map((s) => [s.id, sessionToVM(s, boxDates, s.id === adopterId)]),
    );
    const orderedLive = live.map((s) => vmById.get(s.id)!);
    const orderedPast = past.map((s) => vmById.get(s.id)!);

    // Dates nobody's session has adopted — the topic has no voting session open.
    // They stay votable in an "unfiled" strip so the pre-v4 journey (propose,
    // vote, then an expert opens a session) still works end to end.
    const unfiled = adopterId ? [] : boxDates.filter((d) => !d.session_id);
    const unfiledDates = unfiled.length ? toDateVMs(unfiled).dates : [];

    const deadline = pollByBox.get(box.id)?.voting_deadline_at ?? null;
    const amExpert = boxExperts.some((e) => e.member_id === me.id);

    return {
      id: box.id,
      name: box.name,
      kind: box.kind,
      displayTitle: box.kind === "squad" ? stripSquadPrefix(box.name) : box.name,
      subjectName: box.subject_id ? subjectNameById.get(box.subject_id) ?? null : null,
      expertNames: boxExperts.map((e) => nameOf(e.member_id)),
      followerNames: boxAttendees.map((a) => nameOf(a.member_id)),
      amExpert,
      amFollowing: boxAttendees.some((a) => a.member_id === me.id),
      liveSessions: orderedLive,
      pastSessions: orderedPast,
      unfiledDates,
      votingDeadline: deadline,
      votingClosed: deadline ? Date.parse(deadline) < nowMs : false,
      materials: materialsByBox.get(box.id) ?? [],
      whatsappUrl: whatsappByBox.get(box.id) ?? null,
      archived: Boolean(box.archived_at),
      // Any expert may set the group chat (§5.4 side-table); archiving is the
      // creator's or an admin's call, and hard delete stays admin-only.
      canManageWhatsapp: amExpert || isAdmin,
      canArchive: box.created_by === me.id || isAdmin,
      // The one line a collapsed card promises: soonest confirmed slot, the open
      // vote, or nothing. Unfiled dates count — they're votable on the card too.
      nextSession: nextSessionChip(orderedLive, unfiledDates.filter((d) => !d.withdrawn).length),
    };
  };

  /**
   * A topic plus the membership/subject refs the pure splitters read. The member
   * ids stay server-side — only `vm` crosses to the client.
   */
  type TopicRow = {
    vm: BoxVM;
    experts: ExchangeMembershipRow[];
    followers: ExchangeMembershipRow[];
    created_by: string | null;
    subject_id: string | null;
    subjectName: string | null;
  };

  const topicRows: TopicRow[] = boxes
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((box) => ({
      vm: toVM(box),
      experts: experts.filter((e) => e.box_id === box.id),
      followers: attendees.filter((a) => a.box_id === box.id),
      created_by: box.created_by,
      subject_id: box.subject_id,
      subjectName: box.subject_id ? subjectNameById.get(box.subject_id) ?? null : null,
    }));

  // Archived topics leave every live list and collect in one shelf at the foot
  // of Browse (POR §8) — whether you follow them or not. `splitArchived` keeps
  // the alphabetical order above.
  const { live: liveRows, archived: archivedRows } = splitArchived(
    topicRows.map((t) => ({ ...t, archived: t.vm.archived })),
  );
  const archivedTopics = archivedRows.map((t) => t.vm);

  // "My topics" = following ∨ expert ∨ creator, ordered by what happens soonest so the
  // thing you need to act on is the first card you see.
  const { mine, browse } = splitTopics(liveRows, me.id);
  const myTopics = sortTopicsBySoonestSession(mine.map((t) => t.vm));

  // Browse keeps the Expertise / Study-squad framing (a squad's own title *is* a
  // course name, so a per-subject sub-heading would only repeat it) and uses
  // `groupBySubject` to order the squads: subject buckets alphabetically, the
  // unfiled bucket last. Partitioned on `kind`, not on whether a subject is set,
  // so a subject-tagged expertise topic still lands under Expertise.
  const browseExpertise = browse.filter((t) => t.vm.kind !== "squad").map((t) => t.vm);
  const browseSquads = groupBySubject(browse.filter((t) => t.vm.kind === "squad")).flatMap((g) =>
    g.boxes.map((t) => t.vm),
  );

  const subjectOptions: SubjectOption[] = subjects.map((s) => ({ id: s.id, name: s.name }));

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          Expertise Exchange
        </h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Share what you know and study together. Declare an <strong>expertise</strong> to
          host sessions on an industry or topic, or start a <strong>study squad</strong>{" "}
          for a course. Each topic is a standing circle that runs as many sessions as
          you like — vote on a date, set a fixed time, or log one that already happened.
        </p>
      </div>

      <DismissibleHint
        storageKey="expertise-exchange-howto"
        className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm text-[#78716C]"
      >
        <span className="font-semibold text-[#92400E]">How it works:</span> create an
        expertise topic or a study squad for a subject, then <strong>follow</strong> it to
        hear about its sessions. An expert opens a session — voting on candidate dates, or a
        fixed time when you already know it — and confirms it; <strong>RSVP</strong> to a
        session to get the calendar invite. A joining link is optional: in-person sessions
        just need a location, and you can add the link later. Sessions that have passed
        collapse into the topic&rsquo;s history, so drop the recording or slides on the one
        they belong to — they also appear in Resources.
      </DismissibleHint>

      {/* The v4 recipient-model change (POR §5.6): following used to imply an
          auto-invite. Surfaced once so nobody silently misses a session. */}
      <DismissibleHint
        storageKey="expertise-exchange-rsvp-change"
        className="rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4 text-sm text-[#3F5E7A]"
      >
        <span className="font-semibold text-[#1E3A8A]">What&rsquo;s changed:</span>{" "}
        &ldquo;Register to attend&rdquo; is now <strong>Follow</strong>. Following a topic
        tells you when a session is scheduled, but it no longer sends you a calendar
        invite on its own — <strong>RSVP to the session</strong> to get the invite. Your
        existing registrations carried over as follows, so RSVP to anything you plan to
        join.
      </DismissibleHint>

      <CreateToolbar subjects={subjectOptions} isAdmin={isAdmin} />

      <TopicTabs
        myTopics={myTopics}
        browseExpertise={browseExpertise}
        browseSquads={browseSquads}
        archivedTopics={archivedTopics}
        viewerZone={viewerZone}
        isAdmin={isAdmin}
      />
    </div>
  );
}
