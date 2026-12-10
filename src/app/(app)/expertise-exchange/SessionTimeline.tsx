"use client";

import { useState } from "react";
import {
  formatDateForViewer,
  platformLabel,
  MEETING_PLATFORMS,
  SESSION_MODES,
  type MeetingPlatform,
  type SessionPhase,
} from "@/lib/expertise-exchange";
import { sessionAudienceLine } from "@/lib/expertise-exchange-ui";
import type { ExchangeSessionMode } from "@/lib/db/types";
import {
  addSessionMaterial,
  cancelSession,
  clearVote,
  confirmSession,
  createSession,
  proposeDate,
  rescheduleSession,
  resendCancellation,
  restoreDate,
  setVotePreference,
  toggleRsvp,
  withdrawDate,
  type ActionState,
} from "./actions";

// --- View-model types (plain, serializable — assembled server-side in page.tsx) ---
export type DateVM = {
  id: string;
  startsAt: string; // ISO UTC
  proposedZone: string;
  proposedByName: string;
  withdrawn: boolean;
  /** Whether the viewer may withdraw/restore this candidate (proposer or admin). */
  canWithdraw: boolean;
  /** My preference on this date: 2 ⭐ / 1 〰️ / 0 ⛔ / null = no opinion (abstain). */
  myPreference: 0 | 1 | 2 | null;
  preferCount: number; // ⭐ works
  maybeCount: number; // 〰️ if needed
  cantCount: number; // ⛔ can't (shown, not hidden)
  voteCount: number; // total votes cast
  isRecommended: boolean;
};

export type MaterialVM = {
  id: string;
  title: string;
  url: string;
  canRemove: boolean;
};

/** One session of a topic. A topic is a standing circle with many of these. */
export type SessionVM = {
  id: string;
  mode: ExchangeSessionMode;
  /** Derived server-side via `sessionPhase` — drives which half of the timeline. */
  phase: SessionPhase;
  /** ISO UTC start, or null while the session is still gathering dates. */
  startsAt: string | null;
  proposedZone: string | null;
  confirmedDateId: string | null;
  platform: MeetingPlatform;
  /** Null for in-person sessions, or when the link isn't known yet. */
  meetingUrl: string | null;
  /** Free-text venue for an in-person session. */
  location: string | null;
  /** This session's own candidate slate + tallies. */
  dates: DateVM[];
  recommendedDateId: string | null;
  cancelled: { byName: string; at: string | null; reason: string | null } | null;
  /** Recordings/slides filed under this specific session. */
  materials: MaterialVM[];
  /** Who has RSVP'd to this session, alphabetically. Drives the headcount. */
  goingNames: string[];
  /** Whether the viewer has RSVP'd. */
  amGoing: boolean;
};

const label10 = "text-[10.5px] font-bold uppercase tracking-wide text-[#9AA2A6]";
const inputCls =
  "w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";
const primaryBtn =
  "rounded-lg bg-[#023069] px-3 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60";
const quietBtn =
  "rounded-lg border border-[#D6DBDE] px-3 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2] disabled:opacity-60";

export type RunFn = (fn: () => Promise<ActionState>) => void;


/**
 * The session timeline inside a topic card (POR §8): live sessions (voting or
 * scheduled) in full at the top, past ones collapsed to a one-liner + their
 * recordings below. Experts get a "+ New session" launcher offering the three
 * creation modes. This is what lets a passed session leave the live view instead
 * of pinning the card to a single lifecycle forever.
 */
export function SessionTimeline({
  boxId,
  live,
  past,
  unfiledDates,
  amExpert,
  expertCount,
  followerCount,
  votingClosed,
  viewerZone,
  pending,
  run,
}: {
  boxId: string;
  live: SessionVM[];
  past: SessionVM[];
  /** Candidate dates with no session to belong to yet (pre-v4 rows, mostly). */
  unfiledDates: DateVM[];
  amExpert: boolean;
  /** Experts on this topic — they're always on the invite. */
  expertCount: number;
  /** Members following this topic — notified, but only invited if they RSVP. */
  followerCount: number;
  votingClosed: boolean;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className={label10}>Sessions</p>
        {past.length ? (
          <span className="text-[10.5px] text-[#9AA2A6]">
            {past.length} held
          </span>
        ) : null}
      </div>

      {live.length ? (
        <ul className="flex flex-col gap-3">
          {live.map((s) => (
            <li key={s.id}>
              <LiveSession
                session={s}
                boxId={boxId}
                amExpert={amExpert}
                expertCount={expertCount}
                followerCount={followerCount}
                votingClosed={votingClosed}
                viewerZone={viewerZone}
                pending={pending}
                run={run}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm italic text-[#9AA2A6]">
          {past.length
            ? "No upcoming session. An expert can add the next one."
            : "No sessions yet."}
        </p>
      )}

      {/* Dates proposed against the topic rather than a session (every pre-v4
          date is one). They stay votable here, and the next voting session an
          expert opens adopts them, so nothing proposed is ever stranded. */}
      {unfiledDates.length ? (
        <UnfiledDates
          boxId={boxId}
          dates={unfiledDates}
          votingClosed={votingClosed}
          viewerZone={viewerZone}
          pending={pending}
          run={run}
        />
      ) : null}

      {past.length ? <PastSessions past={past} viewerZone={viewerZone} /> : null}

      {amExpert ? (
        <NewSessionLauncher boxId={boxId} viewerZone={viewerZone} pending={pending} run={run} />
      ) : null}
    </section>
  );
}

/**
 * Candidate dates waiting for a session. Fully votable — the ranking is already
 * useful before anyone opens a session, and the session that adopts them
 * inherits the votes intact.
 */
function UnfiledDates({
  boxId,
  dates,
  votingClosed,
  viewerZone,
  pending,
  run,
}: {
  boxId: string;
  dates: DateVM[];
  votingClosed: boolean;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-[#EEF1F2] bg-[#FAFAFB] p-3">
      <p className="text-sm font-semibold text-[#5A656B]">🗳 Dates suggested for the next session</p>
      <ul className="flex flex-col gap-2">
        {dates.map((d) => (
          <VoteRow
            key={d.id}
            d={d}
            isChosen={false}
            displayZone={viewerZone}
            pending={pending}
            run={run}
            votingLocked={votingClosed}
          />
        ))}
      </ul>
      <ProposeDateForm
        boxId={boxId}
        sessionId={null}
        viewerZone={viewerZone}
        pending={pending}
        run={run}
      />
    </div>
  );
}

/** A voting, scheduled or freshly-cancelled session, rendered in full. */
function LiveSession({
  session,
  boxId,
  amExpert,
  expertCount,
  followerCount,
  votingClosed,
  viewerZone,
  pending,
  run,
}: {
  session: SessionVM;
  boxId: string;
  amExpert: boolean;
  expertCount: number;
  followerCount: number;
  votingClosed: boolean;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  const scheduled = session.phase === "scheduled";
  const cancelled = session.phase === "cancelled";
  const frameCls = cancelled
    ? "border-[#E5E7EB] bg-[#F3F4F6]"
    : scheduled
      ? "border-[#BBECF7] bg-[#F0FBFD]"
      : "border-[#EEF1F2] bg-[#FAFAFB]";

  return (
    <div className={`flex flex-col gap-3 rounded-xl border p-3 ${frameCls}`}>
      <SessionHeadline session={session} viewerZone={viewerZone} />

      {/* RSVP is what gets you the invite (POR §5.6) — so it sits directly under
          the confirmed time, on every scheduled session. */}
      {scheduled ? <RsvpControl session={session} pending={pending} run={run} /> : null}

      {cancelled && amExpert ? (
        <button
          type="button"
          disabled={pending}
          onClick={() => run(() => resendCancellation(session.id))}
          className="self-start text-xs font-semibold text-[#6B7280] hover:underline disabled:opacity-60"
        >
          ✉ Re-send cancellation to participants
        </button>
      ) : null}

      {/* The candidate slate + ranked voting. A scheduled session keeps it
          visible (read-only) so people can see what was chosen and why. */}
      {session.dates.length ? (
        <ul className="flex flex-col gap-2">
          {session.dates.map((d) => (
            <VoteRow
              key={d.id}
              d={d}
              isChosen={d.id === session.confirmedDateId}
              displayZone={viewerZone}
              pending={pending}
              run={run}
              votingLocked={votingClosed || scheduled}
            />
          ))}
        </ul>
      ) : session.phase === "voting" ? (
        <p className="text-sm italic text-[#9AA2A6]">
          No dates proposed yet — anyone can suggest one below.
        </p>
      ) : null}

      {session.phase === "voting" ? (
        <ProposeDateForm
          boxId={boxId}
          sessionId={session.id}
          viewerZone={viewerZone}
          pending={pending}
          run={run}
        />
      ) : null}

      {amExpert ? (
        <SessionExpertControls
          session={session}
          expertCount={expertCount}
          followerCount={followerCount}
          viewerZone={viewerZone}
          pending={pending}
          run={run}
        />
      ) : null}

      {session.materials.length ? <MaterialList materials={session.materials} /> : null}
    </div>
  );
}

/** The one-line "what and when" at the top of a session. */
function SessionHeadline({
  session,
  viewerZone,
}: {
  session: SessionVM;
  viewerZone: string;
}) {
  const fmt =
    session.startsAt && session.proposedZone
      ? formatDateForViewer(session.startsAt, viewerZone, session.proposedZone)
      : null;

  if (session.phase === "cancelled") {
    return (
      <div>
        <p className="text-sm font-semibold text-[#6B7280]">
          🚫 Cancelled{session.cancelled?.byName ? ` by ${session.cancelled.byName}` : ""}
          {fmt ? ` · was ${fmt.primary}` : ""}
        </p>
        {session.cancelled?.reason ? (
          <p className="mt-0.5 text-xs text-[#9AA2A6]">“{session.cancelled.reason}”</p>
        ) : null}
        <p className="mt-0.5 text-xs text-[#9AA2A6]">
          Pick another date below and an expert can re-book this session.
        </p>
      </div>
    );
  }

  if (session.phase === "voting") {
    const open = session.dates.filter((d) => !d.withdrawn).length;
    return (
      <p className="text-sm font-semibold text-[#5A656B]">
        🗳 Voting on {open} date{open === 1 ? "" : "s"}
      </p>
    );
  }

  return (
    <div>
      <p className="text-sm font-semibold text-[#043878]">✅ {fmt?.primary}</p>
      {fmt?.sub ? <p className="text-xs text-[#5A656B]">{fmt.sub}</p> : null}
      {session.location ? (
        <p className="mt-0.5 text-sm text-[#1F2937]">📍 {session.location}</p>
      ) : null}
      {session.meetingUrl ? (
        <a
          href={session.meetingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-block text-sm font-semibold text-[#023069] underline"
        >
          🔗 Join the {platformLabel(session.platform)} meeting
        </a>
      ) : session.location ? null : (
        <p className="mt-1 text-sm text-[#5A656B]">
          No joining link yet — an expert will add one before it starts.
        </p>
      )}
    </div>
  );
}

/**
 * Per-session RSVP (POR §8). Following a topic is interest; RSVP is the commit
 * that puts you on the invite. Headcount is always visible; the roster is behind
 * a disclosure so a well-attended session doesn't blow out the card.
 */
function RsvpControl({
  session,
  pending,
  run,
}: {
  session: SessionVM;
  pending: boolean;
  run: RunFn;
}) {
  const [showWho, setShowWho] = useState(false);
  const count = session.goingNames.length;
  const listId = `rsvps-${session.id}`;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={pending}
          aria-pressed={session.amGoing}
          onClick={() => run(() => toggleRsvp(session.id))}
          className={
            session.amGoing
              ? "rounded-lg border border-[#A7D7F3] bg-[#D1EDFA] px-3 py-1.5 text-xs font-semibold text-[#043878] hover:brightness-95 disabled:opacity-60"
              : "rounded-lg bg-[#023069] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
          }
        >
          {session.amGoing ? "Going ✓" : "RSVP"}
        </button>
        {count ? (
          <button
            type="button"
            onClick={() => setShowWho((v) => !v)}
            aria-expanded={showWho}
            aria-controls={listId}
            className="text-xs font-semibold text-[#5A656B] hover:underline"
          >
            {count} going
            <span aria-hidden className="ml-1 text-[#9AA2A6]">
              {showWho ? "▴" : "▾"}
            </span>
          </button>
        ) : (
          <span className="text-xs text-[#9AA2A6]">No one going yet</span>
        )}
      </div>
      {showWho && count ? (
        <div id={listId} className="flex flex-wrap gap-1.5">
          {session.goingNames.map((n, i) => (
            <span
              key={`${n}-${i}`}
              className="rounded-full bg-[#EEF1F2] px-2 py-0.5 text-[11px] text-[#5A656B]"
            >
              {n}
            </span>
          ))}
        </div>
      ) : null}
      {!session.amGoing ? (
        <p className="text-[11px] text-[#9AA2A6]">RSVP to get the calendar invite.</p>
      ) : null}
    </div>
  );
}

/**
 * Past sessions, collapsed. This is the fix for "the voting view never clears":
 * once a session's slot passes it drops out of the live list into a one-liner
 * that carries only what still matters — when it was and what came out of it.
 */
function PastSessions({ past, viewerZone }: { past: SessionVM[]; viewerZone: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-[#EEF1F2] bg-[#F7F7F8] p-2.5">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left text-xs font-semibold text-[#5A656B]"
      >
        <span>
          🗂 Past sessions ({past.length})
        </span>
        <span aria-hidden className="text-[#9AA2A6]">
          {open ? "▾" : "▸"}
        </span>
      </button>
      {open ? (
        <ul className="mt-2 flex flex-col gap-2">
          {past.map((s) => {
            const fmt =
              s.startsAt && s.proposedZone
                ? formatDateForViewer(s.startsAt, viewerZone, s.proposedZone)
                : null;
            return (
              <li key={s.id} className="border-t border-[#E5E9EB] pt-2 first:border-t-0 first:pt-0">
                <p className="text-xs text-[#5A656B]">
                  {s.phase === "cancelled" ? "🚫 Cancelled" : "✔ Held"}
                  {fmt ? ` · ${fmt.primary.replace(" (your time)", "")}` : ""}
                </p>
                {s.materials.length ? (
                  <ul className="mt-1 flex flex-col gap-0.5">
                    {s.materials.map((m) => (
                      <li key={m.id}>
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-[#023069] underline"
                        >
                          🎬 {m.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-0.5 text-xs italic text-[#9AA2A6]">No recording filed.</p>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * A live session's own materials, read-only. Removal lives in the topic-level
 * materials section so there's one place to manage them.
 */
function MaterialList({ materials }: { materials: MaterialVM[] }) {
  return (
    <ul className="flex flex-col gap-1">
      {materials.map((m) => (
        <li key={m.id} className="text-sm">
          <a
            href={m.url}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#023069] underline"
          >
            🎬 {m.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

// Full IANA zone list (falls back to a small set on older runtimes).
const FALLBACK_ZONES = [
  "Europe/Paris",
  "Europe/London",
  "America/New_York",
  "America/Los_Angeles",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Hong_Kong",
];
type IntlWithZones = typeof Intl & { supportedValuesOf?: (key: string) => string[] };
const supportedZones = (Intl as IntlWithZones).supportedValuesOf;
const ALL_ZONES: string[] =
  typeof supportedZones === "function" ? supportedZones("timeZone") : FALLBACK_ZONES;

function ZonePicker({
  zone,
  setZone,
  label,
}: {
  zone: string;
  setZone: (z: string) => void;
  label: string;
}) {
  return (
    <select
      value={zone}
      onChange={(e) => setZone(e.target.value)}
      aria-label={label}
      className={inputCls}
    >
      {ALL_ZONES.map((z) => (
        <option key={z} value={z}>
          {z.replace(/_/g, " ")}
        </option>
      ))}
    </select>
  );
}

/** Propose a candidate date onto one session's slate. Any member may propose. */
function ProposeDateForm({
  boxId,
  sessionId,
  viewerZone,
  pending,
  run,
}: {
  boxId: string;
  /** Null files the date against the topic as a candidate for its next session. */
  sessionId: string | null;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  const [open, setOpen] = useState(false);
  const [dt, setDt] = useState("");
  const [zone, setZone] = useState(viewerZone);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="self-start text-xs font-semibold text-[#023069] hover:underline"
      >
        ＋ Propose a date
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <input
        type="datetime-local"
        value={dt}
        onChange={(e) => setDt(e.target.value)}
        aria-label="Proposed date and time"
        className={inputCls}
      />
      <ZonePicker zone={zone} setZone={setZone} label="Timezone for the proposed date" />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending || !dt}
          onClick={() =>
            run(async () => {
              const r = await proposeDate(boxId, dt, zone, sessionId);
              if (r.ok) {
                setDt("");
                setOpen(false);
              }
              return r;
            })
          }
          className={primaryBtn}
        >
          Propose this date
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

const PREF_SEGMENTS: { value: 0 | 1 | 2; label: string; icon: string; active: string }[] = [
  { value: 2, label: "Works", icon: "⭐", active: "border-[#A7D7F3] bg-[#D1EDFA] text-[#043878]" },
  { value: 1, label: "If needed", icon: "〰️", active: "border-[#FDE68A] bg-[#FEF3C7] text-[#92400E]" },
  { value: 0, label: "Can't", icon: "⛔", active: "border-[#FECACA] bg-[#FEE2E2] text-[#B91C1C]" },
];

function VoteRow({
  d,
  isChosen,
  displayZone,
  pending,
  run,
  votingLocked,
}: {
  d: DateVM;
  /** True when this candidate is the session's confirmed slot. */
  isChosen: boolean;
  displayZone: string;
  pending: boolean;
  run: RunFn;
  votingLocked: boolean;
}) {
  const fmt = formatDateForViewer(d.startsAt, displayZone, d.proposedZone);
  const rowCls = d.withdrawn
    ? "border-[#EEF1F2] bg-[#F7F7F8] opacity-60"
    : isChosen
      ? "border-[#A7D7F3] bg-[#ECF7FD]"
      : d.isRecommended
        ? "border-[#A7D7F3] bg-[#F0FBFD]"
        : "border-[#EEF1F2] bg-white";
  return (
    <li className={`rounded-lg border px-3 py-2 ${rowCls}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm text-[#1F2937]">
            📅 {fmt.primary}
            {isChosen ? (
              <span className="ml-1.5 rounded-full bg-[#D1EDFA] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#043878]">
                ● Chosen
              </span>
            ) : d.isRecommended && !d.withdrawn ? (
              <span className="ml-1.5 rounded-full bg-[#D1EDFA] px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#043878]">
                ★ Recommended
              </span>
            ) : null}
            {d.withdrawn ? (
              <span className="ml-1.5 text-xs italic text-[#9AA2A6]">withdrawn</span>
            ) : null}
          </p>
          <p className="text-xs text-[#9AA2A6]">
            {fmt.sub ? `${fmt.sub} · ` : ""}proposed by {d.proposedByName}
          </p>
          <p className="mt-0.5 text-xs text-[#5A656B]">
            ⭐ {d.preferCount} · 〰️ {d.maybeCount} · ⛔ {d.cantCount}
            {d.isRecommended && d.cantCount > 0 ? (
              <span className="ml-1 font-semibold text-[#C0392B]">
                ⚠ {d.cantCount} can’t make this
              </span>
            ) : null}
          </p>
        </div>
        {d.canWithdraw ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => (d.withdrawn ? restoreDate(d.id) : withdrawDate(d.id)))}
            title={d.withdrawn ? "Restore this date" : "Withdraw this date"}
            className="shrink-0 text-xs text-[#9AA2A6] hover:text-[#C0392B] disabled:opacity-60"
          >
            {d.withdrawn ? "↩ Restore" : "✕ Withdraw"}
          </button>
        ) : null}
      </div>
      {!d.withdrawn ? (
        <div className="mt-2 flex flex-wrap gap-1">
          {PREF_SEGMENTS.map((seg) => {
            const isActive = d.myPreference === seg.value;
            return (
              <button
                key={seg.value}
                type="button"
                disabled={pending || votingLocked}
                aria-pressed={isActive}
                onClick={() =>
                  run(() => (isActive ? clearVote(d.id) : setVotePreference(d.id, seg.value)))
                }
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  isActive
                    ? seg.active
                    : "border-[#D6DBDE] bg-white text-[#5A656B] hover:bg-[#EEF1F2]"
                }`}
              >
                {seg.icon} {seg.label}
              </button>
            );
          })}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Expert controls for ONE session: confirm/re-book while it's still gathering
 * dates, or reschedule / change the link / cancel once it's scheduled. Platform
 * and link are optional throughout — an in-person session just fills Location.
 */
function SessionExpertControls({
  session,
  expertCount,
  followerCount,
  viewerZone,
  pending,
  run,
}: {
  session: SessionVM;
  expertCount: number;
  followerCount: number;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  const eligible = session.dates.filter((d) => !d.withdrawn);
  const [chosenDate, setChosenDate] = useState(
    session.confirmedDateId ?? session.recommendedDateId ?? eligible[0]?.id ?? "",
  );
  const [platform, setPlatform] = useState<MeetingPlatform>(session.platform);
  const [url, setUrl] = useState(session.meetingUrl ?? "");
  const [location, setLocation] = useState(session.location ?? "");

  // Since v4 the invite goes to RSVPs + experts, not to everyone following, so
  // every confirm prompt names that audience explicitly.
  const audience = sessionAudienceLine({
    going: session.goingNames.length,
    experts: expertCount,
    followers: followerCount,
  });
  const inviteCount = session.goingNames.length + expertCount;

  const scheduled = session.phase === "scheduled";
  const chosen = eligible.find((d) => d.id === chosenDate);
  const trimmedUrl = url.trim();
  const urlUsable = trimmedUrl === "" || /^https:\/\//i.test(trimmedUrl);

  if (!eligible.length && !scheduled) {
    return (
      <p className="text-xs italic text-[#9AA2A6]">
        Add a candidate date to confirm this session.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-2 border-t border-[#E5E9EB] pt-3">
      <p className={label10}>{scheduled ? "Manage this session" : "Confirm this session"}</p>

      <select
        value={chosenDate}
        onChange={(e) => setChosenDate(e.target.value)}
        aria-label={scheduled ? "Reschedule to date" : "Date to confirm"}
        className={inputCls}
      >
        {eligible.map((d) => {
          const fmt = formatDateForViewer(d.startsAt, viewerZone, d.proposedZone);
          return (
            <option key={d.id} value={d.id}>
              {d.id === session.confirmedDateId ? "● " : d.isRecommended ? "★ " : ""}
              {fmt.primary} — ⭐{d.preferCount} · 〰️{d.maybeCount} · ⛔{d.cantCount}
            </option>
          );
        })}
      </select>
      {chosen && chosen.cantCount > 0 ? (
        <p className="text-xs font-semibold text-[#C0392B]">
          ⚠ {chosen.cantCount} {chosen.cantCount === 1 ? "person" : "people"} can’t make this slot.
        </p>
      ) : null}

      <LinkAndLocationFields
        platform={platform}
        setPlatform={setPlatform}
        url={url}
        setUrl={setUrl}
        location={location}
        setLocation={setLocation}
      />

      <div className="flex flex-wrap gap-2">
        {scheduled ? (
          <>
            <button
              type="button"
              disabled={
                pending || !chosenDate || !urlUsable || chosenDate === session.confirmedDateId
              }
              onClick={() => {
                if (
                  window.confirm(
                    `Reschedule to the new time and send an updated invite to ${audience}`,
                  )
                ) {
                  run(() =>
                    rescheduleSession(
                      session.id,
                      chosenDate,
                      platform,
                      trimmedUrl,
                      undefined,
                      location.trim(),
                    ),
                  );
                }
              }}
              className={primaryBtn}
            >
              Reschedule &amp; notify {inviteCount}
            </button>
            <button
              type="button"
              disabled={pending || !urlUsable || !session.confirmedDateId}
              onClick={() => {
                if (window.confirm(`Send an updated invite with these details to ${audience}`)) {
                  run(() =>
                    rescheduleSession(
                      session.id,
                      session.confirmedDateId!,
                      platform,
                      trimmedUrl,
                      undefined,
                      location.trim(),
                    ),
                  );
                }
              }}
              className={quietBtn}
            >
              Change link only
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const reason = window.prompt(
                  `Cancel this session? A cancellation goes to ${audience} Optionally add a reason:`,
                );
                // prompt returns null on Cancel (abort), string (incl. "") on OK.
                if (reason !== null) {
                  run(() => cancelSession(session.id, reason.trim() || undefined));
                }
              }}
              className="rounded-lg border border-[#FECACA] px-3 py-2 text-sm font-semibold text-[#B91C1C] hover:bg-[#FEE2E2] disabled:opacity-60"
            >
              Cancel session
            </button>
          </>
        ) : (
          <button
            type="button"
            disabled={pending || !chosenDate || !urlUsable}
            onClick={() => {
              if (
                window.confirm(
                  `Confirm this session? A calendar invite goes to ${audience}`,
                )
              ) {
                run(() =>
                  confirmSession(session.id, chosenDate, platform, trimmedUrl, location.trim()),
                );
              }
            }}
            className={primaryBtn}
          >
            {session.phase === "cancelled" ? "Re-book session & notify" : "Confirm session & notify"}
          </button>
        )}
      </div>
      {!urlUsable ? (
        <p className="text-xs font-semibold text-[#C0392B]">
          A joining link must start with https:// — or leave it empty for now.
        </p>
      ) : null}
    </div>
  );
}

/** Platform + optional link + optional in-person location, shared by the forms. */
function LinkAndLocationFields({
  platform,
  setPlatform,
  url,
  setUrl,
  location,
  setLocation,
}: {
  platform: MeetingPlatform;
  setPlatform: (p: MeetingPlatform) => void;
  url: string;
  setUrl: (u: string) => void;
  location: string;
  setLocation: (l: string) => void;
}) {
  return (
    <>
      <div className="flex gap-2">
        <select
          value={platform}
          onChange={(e) => setPlatform(e.target.value as MeetingPlatform)}
          aria-label="Meeting platform"
          className={`${inputCls} max-w-[9rem]`}
        >
          {MEETING_PLATFORMS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <input
          type="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://… (optional)"
          aria-label="Meeting link (optional)"
          maxLength={300}
          className={inputCls}
        />
      </div>
      <input
        type="text"
        value={location}
        onChange={(e) => setLocation(e.target.value)}
        placeholder="Where, if in person (optional)"
        aria-label="Location (optional)"
        maxLength={200}
        className={inputCls}
      />
    </>
  );
}

/**
 * "+ New session" — the expert-only launcher for the three creation modes
 * (POR §6/§8). This is what unblocks the cases v3 had no home for: a fixed time
 * with no vote, an in-person session with no link, and a session that already
 * happened and just needs its recording filed.
 */
function NewSessionLauncher({
  boxId,
  viewerZone,
  pending,
  run,
}: {
  boxId: string;
  viewerZone: string;
  pending: boolean;
  run: RunFn;
}) {
  const [mode, setMode] = useState<ExchangeSessionMode | null>(null);
  const [dt, setDt] = useState("");
  const [zone, setZone] = useState(viewerZone);
  const [platform, setPlatform] = useState<MeetingPlatform>("teams");
  const [url, setUrl] = useState("");
  const [location, setLocation] = useState("");

  function reset() {
    setMode(null);
    setDt("");
    setUrl("");
    setLocation("");
  }

  if (!mode) {
    return (
      <div className="flex flex-wrap items-center gap-2 border-t border-[#EEF1F2] pt-3">
        <span className={label10}>＋ New session</span>
        {SESSION_MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => setMode(m.value)}
            title={m.hint}
            className="rounded-full border border-[#D6DBDE] bg-white px-2.5 py-1 text-xs font-semibold text-[#5A656B] hover:bg-[#EEF1F2]"
          >
            {m.label}
          </button>
        ))}
      </div>
    );
  }

  const needsTime = mode !== "voted";
  const trimmedUrl = url.trim();
  const urlUsable = trimmedUrl === "" || /^https:\/\//i.test(trimmedUrl);
  const hint = SESSION_MODES.find((m) => m.value === mode)?.hint ?? "";

  return (
    <div className="flex flex-col gap-2 border-t border-[#EEF1F2] pt-3">
      <p className="text-xs font-semibold text-[#5A656B]">
        {SESSION_MODES.find((m) => m.value === mode)?.label}
      </p>
      <p className="text-xs text-[#9AA2A6]">{hint}</p>

      {needsTime ? (
        <>
          <input
            type="datetime-local"
            value={dt}
            onChange={(e) => setDt(e.target.value)}
            aria-label="Session date and time"
            className={inputCls}
          />
          <ZonePicker zone={zone} setZone={setZone} label="Timezone for the session" />
        </>
      ) : null}

      {/* A logged session is history — it never needs a joining link. */}
      {mode === "fixed" ? (
        <LinkAndLocationFields
          platform={platform}
          setPlatform={setPlatform}
          url={url}
          setUrl={setUrl}
          location={location}
          setLocation={setLocation}
        />
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={pending || (needsTime && !dt) || !urlUsable}
          onClick={() =>
            run(async () => {
              const r = await createSession(boxId, mode, {
                startsAt: needsTime ? dt : undefined,
                zone: needsTime ? zone : undefined,
                platform,
                url: trimmedUrl,
                location: location.trim(),
              });
              if (r.ok) reset();
              return r;
            })
          }
          className={primaryBtn}
        >
          {mode === "logged" ? "Log this session" : mode === "fixed" ? "Schedule & notify" : "Open voting"}
        </button>
        <button
          type="button"
          onClick={reset}
          className="text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

/**
 * Add a recording/material, optionally filed under one of the topic's sessions
 * (POR §5.5). Files land in `/resources` too, tagged `kind='recording'`.
 */
export function AddMaterialForm({
  boxId,
  sessions,
  pending,
  run,
  viewerZone,
}: {
  boxId: string;
  /** Every session of this topic, most useful first (past ones lead). */
  sessions: SessionVM[];
  pending: boolean;
  run: RunFn;
  viewerZone: string;
}) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const [sessionId, setSessionId] = useState("");

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1.5 self-start text-xs font-semibold text-[#023069] hover:underline"
      >
        ＋ Add a recording or material link
      </button>
    );
  }

  return (
    <div className="mt-2 flex flex-col gap-2">
      <input
        type="url"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://… (recording, slides, notes)"
        aria-label="Material link"
        maxLength={300}
        className={inputCls}
      />
      <input
        type="text"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Title (e.g. Recording, Slides)"
        aria-label="Material title"
        maxLength={120}
        className={inputCls}
      />
      {sessions.length ? (
        <select
          value={sessionId}
          onChange={(e) => setSessionId(e.target.value)}
          aria-label="File under a session"
          className={inputCls}
        >
          <option value="">The topic (no specific session)</option>
          {sessions.map((s) => {
            const fmt =
              s.startsAt && s.proposedZone
                ? formatDateForViewer(s.startsAt, viewerZone, s.proposedZone).primary.replace(
                    " (your time)",
                    "",
                  )
                : "Session being voted on";
            return (
              <option key={s.id} value={s.id}>
                {fmt}
              </option>
            );
          })}
        </select>
      ) : null}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending || !/^https:\/\//i.test(url.trim())}
          onClick={() =>
            run(async () => {
              const r = await addSessionMaterial(
                boxId,
                sessionId || null,
                url.trim(),
                title.trim(),
              );
              if (r.ok) {
                setUrl("");
                setTitle("");
                setSessionId("");
                setOpen(false);
              }
              return r;
            })
          }
          className="rounded-lg bg-[#023069] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          Add material
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
