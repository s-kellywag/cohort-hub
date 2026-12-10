/**
 * Framework-free pure logic for the Expertise Exchange feature, ported from the
 * original Google Apps Script prototype (intake/expertise-exchange). All
 * time-zone math uses the browser/Node `Intl` API — no date libraries. Safe to
 * import from both server and client code (no `server-only`).
 *
 * See intake/expertise-exchange/HANDOFF.md §4.1, §4.3, §4.4, §4.6.
 */

import type { ExchangeSessionRow } from "@/lib/db/types";
import { ALLOWED_EMAIL_DOMAIN, escapeDomain } from "./email-domain.ts";

/** Capitalize a dot-part hyphen-aware: 'jean-luc' -> 'Jean-Luc'. */
function capWord(w: string): string {
  return String(w)
    .split("-")
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1))
    .join("-");
}

/**
 * Human display name derived from a cohort email (HANDOFF §4.1). The local part
 * is split on '.'; the first part is capitalized (hyphen-aware) and the
 * uppercased first letter of the LAST part is appended with a period.
 *
 * 'first-name.surname@cohort.example' -> 'First-Name S.'
 * 'student.one@cohort.example'        -> 'Student O.'
 * A single-part local (no '.') is returned capitalized with no initial.
 */
export function displayName(email: string): string {
  const local = String(email ?? "").split("@")[0];
  const parts = local.split(".");
  if (parts.length < 2) return capWord(local);
  const lastInitial = (parts[parts.length - 1].charAt(0) || "").toUpperCase();
  return capWord(parts[0]) + (lastInitial ? ` ${lastInitial}.` : "");
}

/** Regex from HANDOFF §4.1: requires ≥2 dot-parts, allows digits/hyphens/apostrophes. */
const localPartRe = "[a-z][a-z0-9'-]*(\\.[a-z][a-z0-9'-]*)+";
const emailRe = (domain: string) =>
  new RegExp(`^${localPartRe}@${escapeDomain(domain)}$`);
const COHORT_EMAIL_RE = emailRe(ALLOWED_EMAIL_DOMAIN);

/**
 * Validate a cohort email in the form `firstname.lastname@<allowed domain>`
 * (HANDOFF §4.1). The input is lowercased before testing, matching the
 * prototype (both client and server validated identically). `domain`
 * defaults to ALLOWED_EMAIL_DOMAIN; tests inject a reserved test domain.
 */
export function isValidCohortEmail(
  email: string,
  domain: string = ALLOWED_EMAIL_DOMAIN,
): boolean {
  const re = domain === ALLOWED_EMAIL_DOMAIN ? COHORT_EMAIL_RE : emailRe(domain);
  return re.test(String(email ?? "").toLowerCase());
}

/**
 * Offset (in milliseconds) of `zone` at a given instant. Positive when the
 * zone is ahead of UTC (e.g. Europe/Paris in summer is +2h -> +7_200_000).
 * Uses `Intl` so DST is handled correctly.
 */
export function zoneOffsetMs(instant: Date, zone: string): number {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p: Record<string, string> = {};
  for (const part of f.formatToParts(instant)) p[part.type] = part.value;
  // Reassemble the local wall-clock the zone shows for this instant as if it
  // were UTC, then compare with the true instant to recover the offset.
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour) === 24 ? 0 : Number(p.hour),
    Number(p.minute),
    Number(p.second),
  );
  return asUtc - instant.getTime();
}

/**
 * Convert a wall-clock 'YYYY-MM-DDTHH:mm' string interpreted IN `zone` to the
 * real UTC instant (HANDOFF §4.3). DST-safe with no libraries: guess the
 * instant naively, resolve the zone offset there, correct, then resolve again
 * at the corrected instant (double-resolve handles DST boundary jumps).
 * Seconds in the input are accepted but the prototype used minute precision.
 */
export function wallClockToUtc(dateTimeLocal: string, zone: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(
    String(dateTimeLocal),
  );
  if (!m) throw new Error(`Invalid wall-clock date-time: ${dateTimeLocal}`);
  const [, y, mo, d, h, mi, s] = m;
  const guess = Date.UTC(
    Number(y),
    Number(mo) - 1,
    Number(d),
    Number(h),
    Number(mi),
    s ? Number(s) : 0,
  );
  let off = zoneOffsetMs(new Date(guess), zone);
  const corrected = guess - off;
  off = zoneOffsetMs(new Date(corrected), zone);
  return new Date(guess - off);
}

/** Friendly city label for an IANA zone, mirroring the prototype's fixed list. */
const CITY_LABELS: Record<string, string> = {
  "Europe/Paris": "Paris",
  "Europe/London": "London",
  "America/New_York": "New York",
  "America/Los_Angeles": "San Francisco",
  "Asia/Dubai": "Abu Dhabi",
  "Asia/Singapore": "Singapore",
  "Asia/Hong_Kong": "Hong Kong",
};

function cityLabel(zone: string): string {
  return (
    CITY_LABELS[zone] ??
    String(zone).split("/").pop()!.replace(/_/g, " ")
  );
}

const PARIS = "Europe/Paris";

/**
 * Whether Europe/Paris observes daylight saving (CEST, +2h) at the given
 * instant. Fixes the prototype's hardcoded 'CET' label bug (HANDOFF §4.4/§8):
 * Paris is UTC+1 (CET) in winter and UTC+2 (CEST) in summer.
 */
function parisIsDst(instant: Date): boolean {
  return zoneOffsetMs(instant, PARIS) > 60 * 60 * 1000;
}

/** Paris abbreviation for the instant: 'CEST' in summer, 'CET' in winter. */
function parisAbbrev(instant: Date): string {
  return parisIsDst(instant) ? "CEST" : "CET";
}

function timeInZone(instant: Date, zone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(instant);
}

function fullInZone(instant: Date, zone: string): string {
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    weekday: "short",
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(instant);
  return `${date}, ${timeInZone(instant, zone)}`;
}

/**
 * Format a proposed/confirmed session date for a specific viewer (HANDOFF §4.4).
 *
 * @param startsAtIso   the UTC instant (ISO 8601) of the session.
 * @param viewerZone    the viewer's IANA zone (their detected time zone).
 * @param proposedZone  the IANA zone the date was proposed from (for the
 *                       "in <city>" sub-line).
 * @returns `primary` — the date/time in the viewer's zone, suffixed
 *          " (your time)"; and `sub` — a "·"-joined sub-line with the Paris
 *          equivalent (labeled CET/CEST correctly for the instant) when the
 *          viewer isn't in Paris, plus the proposer's-zone time when it differs
 *          from both the viewer and Paris. `sub` is null when empty.
 */
export function formatDateForViewer(
  startsAtIso: string,
  viewerZone: string,
  proposedZone: string,
): { primary: string; sub: string | null } {
  const instant = new Date(startsAtIso);
  const primary = `${fullInZone(instant, viewerZone)} (your time)`;

  const subParts: string[] = [];
  if (viewerZone !== PARIS) {
    subParts.push(`${timeInZone(instant, PARIS)} ${parisAbbrev(instant)} in Paris`);
  }
  if (proposedZone !== PARIS && proposedZone !== viewerZone) {
    subParts.push(`${timeInZone(instant, proposedZone)} in ${cityLabel(proposedZone)}`);
  }

  return { primary, sub: subParts.length ? subParts.join(" · ") : null };
}

/**
 * Keyword-matched sector icons (HANDOFF §4.6), ported from the prototype's
 * ICONS table. First matching regex on the lowercased name wins; order matters.
 */
// Keywords are exactly those documented in HANDOFF §4.6 — do not add aliases;
// extra keywords collide across rows and break the first-match ordering.
const ICONS: [RegExp, string][] = [
  [/legal|governance/, "⚖️"],
  [/invest|finance|equity/, "📈"],
  [/bank/, "🏦"],
  [/venture|entrepreneur|startup|business/, "🚀"],
  [/medical|pharma|health/, "🩺"],
  [/marketing|brand/, "📣"],
  [/politic|government|policy/, "🏛️"],
  [/tech|digital|data|ai/, "💻"],
  [/real estate|property/, "🏠"],
  [/energy|climate/, "⚡"],
  [/educat|teach/, "🎓"],
  [/hr|people|talent/, "👥"],
  [/supply|logistic/, "🚚"],
  [/consult|strateg/, "🧭"],
  [/luxury|retail|fashion/, "🛍️"],
  [/food|agri/, "🌾"],
  [/insurance|risk/, "🛡️"],
  [/media|entertainment|sport/, "🎬"],
];

/**
 * Pick an emoji icon for a box (HANDOFF §4.6). Study squads always get 📚;
 * expertise boxes get the first keyword match on the lowercased name, default
 * 💡.
 */
export function iconForBox(name: string, kind: "expertise" | "squad"): string {
  if (kind === "squad") return "📚";
  const lower = String(name ?? "").toLowerCase();
  for (const [re, icon] of ICONS) if (re.test(lower)) return icon;
  return "💡";
}

export type MeetingPlatform = "teams" | "zoom" | "other";

/** Ordered platform options for the session-confirm picker. */
export const MEETING_PLATFORMS: { value: MeetingPlatform; label: string }[] = [
  { value: "teams", label: "Microsoft Teams" },
  { value: "zoom", label: "Zoom" },
  { value: "other", label: "Other" },
];

/** Human label for a stored meeting platform, e.g. "Microsoft Teams". */
export function platformLabel(platform: string): string {
  return MEETING_PLATFORMS.find((p) => p.value === platform)?.label ?? "meeting";
}

// --------------------------------------------------------------------------
// Ranked timeslot voting — winning-slot recommendation.
// --------------------------------------------------------------------------
// A vote is a preference: 2 = ⭐ works/preferred, 1 = 〰️ if needed, 0 = ⛔ can't.
// This is ADVISORY: it recommends a slot; an expert still confirms any slot.
// Pure and deterministic (no Date.now / no I/O) so it unit-tests cleanly.

/** A candidate date with the preference votes cast on it. */
export interface SlotCandidate {
  dateId: string;
  /** ISO UTC instant the slot starts. Used only as a late, stable tie-break. */
  startsAt: string;
  /** True if the candidate was withdrawn — excluded from selection. */
  withdrawn?: boolean;
  /** Every cast preference on this slot (omit abstainers — a no-row is not a 0). */
  preferences: number[];
}

/** Per-candidate tally the leaderboard renders (veto count shown, not just used). */
export interface SlotTally {
  dateId: string;
  startsAt: string;
  withdrawn: boolean;
  /** Σ preference. */
  score: number;
  /** Voters who can attend at all (preference ≥ 1). */
  attendableCount: number;
  /** Voters who marked ⛔ can't (preference === 0). */
  vetoCount: number;
  /** Voters who marked ⭐ works (preference === 2). */
  yesCount: number;
  /** Total votes cast (excludes abstainers). */
  voteCount: number;
}

export interface SlotResult {
  /** The recommended date id, or null when no eligible candidate exists. */
  winnerId: string | null;
  /** Tallies for ALL candidates (withdrawn included, flagged), ranked best-first
   *  among eligible ones; withdrawn candidates sort last. */
  ranked: SlotTally[];
}

function tally(c: SlotCandidate): SlotTally {
  let score = 0;
  let attendableCount = 0;
  let vetoCount = 0;
  let yesCount = 0;
  for (const p of c.preferences) {
    // Clamp to the valid domain [0,2] so a bad input can't skew the score
    // (the DB CHECK already guarantees 0/1/2; this is defense in depth).
    const pref = Math.max(0, Math.min(2, Math.round(p))) as 0 | 1 | 2;
    score += pref;
    if (pref >= 1) attendableCount += 1;
    if (pref === 0) vetoCount += 1;
    if (pref === 2) yesCount += 1;
  }
  return {
    dateId: c.dateId,
    startsAt: c.startsAt,
    withdrawn: Boolean(c.withdrawn),
    score,
    attendableCount,
    vetoCount,
    yesCount,
    voteCount: c.preferences.length,
  };
}

/**
 * Compare two eligible tallies; returns <0 if `a` should rank ahead of `b`.
 * Order (reviewer-agreed): score → most who can attend → fewest vetoes →
 * most ⭐ → earliest start → smallest dateId (fully deterministic final tie-break).
 */
function compareTallies(a: SlotTally, b: SlotTally): number {
  if (a.score !== b.score) return b.score - a.score;
  if (a.attendableCount !== b.attendableCount) return b.attendableCount - a.attendableCount;
  if (a.vetoCount !== b.vetoCount) return a.vetoCount - b.vetoCount;
  if (a.yesCount !== b.yesCount) return b.yesCount - a.yesCount;
  const at = Date.parse(a.startsAt);
  const bt = Date.parse(b.startsAt);
  if (at !== bt) return at - bt;
  return a.dateId < b.dateId ? -1 : a.dateId > b.dateId ? 1 : 0;
}

/**
 * Recommend the winning timeslot from ranked preference votes. Withdrawn
 * candidates are excluded from selection (and sorted last in `ranked`).
 * Returns `winnerId: null` when no eligible candidate exists.
 */
export function selectWinningSlot(candidates: SlotCandidate[]): SlotResult {
  const tallies = candidates.map(tally);
  const ranked = [...tallies].sort((a, b) => {
    if (a.withdrawn !== b.withdrawn) return a.withdrawn ? 1 : -1; // withdrawn last
    return compareTallies(a, b);
  });
  const winner = ranked.find((t) => !t.withdrawn);
  return { winnerId: winner ? winner.dateId : null, ranked };
}

// --------------------------------------------------------------------------
// v4 — a topic (standing circle) has MANY sessions over time.
// --------------------------------------------------------------------------
// Topics-and-sessions model (expertise exchange v4).

/** Where a session sits in its lifecycle. `completed` is derived, never stored. */
export type SessionPhase = "voting" | "scheduled" | "completed" | "cancelled";

/**
 * The structural subset of a session row `sessionPhase` needs. `status` keeps
 * its v3 domain (`'confirmed' | 'cancelled'`) — the app reads `confirmed` as
 * "scheduled" and derives `completed` — and the start instant may arrive either
 * denormalized on the session or resolved from its confirmed date, so it is
 * optional here.
 */
export interface SessionPhaseInput {
  status?: ExchangeSessionRow["status"] | null;
  /** ISO UTC instant the session starts; null/absent while still gathering dates. */
  starts_at?: string | null;
}

/**
 * Derive a session's phase at `nowMs` (§5.1). Cancelled always wins. A session
 * with a confirmed start is `completed` once that start is in the past and
 * `scheduled` until then. No usable start yet — null, absent or unparseable —
 * means the session is still gathering/voting on dates.
 */
export function sessionPhase(session: SessionPhaseInput, nowMs: number): SessionPhase {
  if (session?.status === "cancelled") return "cancelled";
  const startsAt = session?.starts_at;
  if (!startsAt) return "voting";
  const start = Date.parse(startsAt);
  if (Number.isNaN(start)) return "voting";
  return start < nowMs ? "completed" : "scheduled";
}

/**
 * Whether ranked voting on a session's slate is closed. v4 keeps the
 * `'confirmed' | 'cancelled'` status domain, so `status` alone can't tell a
 * *voting* session (confirmed, no slot yet) from a *scheduled* one — voting
 * closes only once the session actually has a confirmed slot. Without the
 * `confirmed_date_id` half of this test a freshly-opened voting session (which
 * is created `status='confirmed'`) would reject every vote as "closed".
 */
export function isSessionVotingClosed(
  session: { status?: string | null; confirmed_date_id?: string | null } | null | undefined,
): boolean {
  return session?.status === "confirmed" && Boolean(session?.confirmed_date_id);
}

/** How a session was booked (§6 `createSession`). */
export type SessionMode = "voted" | "fixed" | "logged";

/** Ordered creation modes for the "+ New session" picker, with their copy. */
export const SESSION_MODES: { value: SessionMode; label: string; hint: string }[] = [
  { value: "voted", label: "Vote on dates", hint: "Gather candidate slots and let people rank them." },
  { value: "fixed", label: "Set a fixed time", hint: "You already know when — skip the vote." },
  { value: "logged", label: "Log a past session", hint: "It already happened; just file the recording." },
];

/** Human label for a stored session mode. */
export function sessionModeLabel(mode: string): string {
  return SESSION_MODES.find((m) => m.value === mode)?.label ?? "Session";
}

/** A session as the timeline splitter sees it: its phase inputs plus an id. */
export interface TimelineSession extends SessionPhaseInput {
  id: string;
}

/**
 * Split a topic's sessions into the two halves the card renders (§8): `live` —
 * voting + scheduled, plus a cancellation whose slot hasn't passed yet (it's
 * still re-bookable) — and `past` — completed sessions and cancellations whose
 * slot is behind us, which collapse below.
 *
 * `live` sorts soonest-first with un-dated (still voting) sessions last, so the
 * next thing to happen leads; `past` sorts most-recent-first. Ties break on id
 * so the order is total and stable.
 */
export function splitSessionTimeline<T extends TimelineSession>(
  sessions: readonly T[] | null | undefined,
  nowMs: number,
): { live: T[]; past: T[] } {
  const live: T[] = [];
  const past: T[] = [];
  for (const s of sessions ?? []) {
    const phase = sessionPhase(s, nowMs);
    const start = s.starts_at ? Date.parse(s.starts_at) : Number.NaN;
    const isOver = !Number.isNaN(start) && start < nowMs;
    (phase === "completed" || (phase === "cancelled" && isOver) ? past : live).push(s);
  }
  const startOf = (s: TimelineSession): number => {
    const t = s.starts_at ? Date.parse(s.starts_at) : Number.NaN;
    return Number.isNaN(t) ? Number.NaN : t;
  };
  live.sort((a, b) => {
    const at = startOf(a);
    const bt = startOf(b);
    // Un-dated (voting) sessions sort after every dated one.
    if (Number.isNaN(at) !== Number.isNaN(bt)) return Number.isNaN(at) ? 1 : -1;
    if (!Number.isNaN(at) && at !== bt) return at - bt;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  past.sort((a, b) => {
    const at = startOf(a);
    const bt = startOf(b);
    if (Number.isNaN(at) !== Number.isNaN(bt)) return Number.isNaN(at) ? 1 : -1;
    if (!Number.isNaN(at) && at !== bt) return bt - at; // most recent first
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return { live, past };
}

/**
 * The nudge shown after scheduling a session with no joining link (§6
 * `confirmSession`). Only a *future* online session needs one — a past (logged)
 * session never will, and an in-person session with a location is complete as
 * it stands. Returns null when there's nothing to say.
 */
export function missingLinkNotice(args: {
  hasLink: boolean;
  hasLocation: boolean;
  /** ISO UTC start, or null while the session is still gathering dates. */
  startsAt?: string | null;
  nowMs: number;
}): string | null {
  if (args.hasLink || args.hasLocation) return null;
  if (!args.startsAt) return null;
  const start = Date.parse(args.startsAt);
  if (Number.isNaN(start) || start < args.nowMs) return null;
  return "No joining link yet — add one before it starts.";
}

/**
 * iCalendar UID for one Expertise Exchange session (§9). Keyed on the SESSION,
 * not the box, since v4 — a topic's sessions must move and cancel independently
 * in everyone's calendar. Emailed invites and the subscribe feed must agree on
 * this exact string or subscribers get duplicates.
 */
export function exchangeSessionUid(sessionId: string): string {
  return `exchange-session-${sessionId}@cohort-hub`;
}

/** In-app calendar event id for a session (§9). Stable across reschedules. */
export function exchangeSessionEventId(sessionId: string): string {
  return `exchange:${sessionId}`;
}

/** A member id, or a join row carrying one (`exchange_experts`/`exchange_attendees`). */
export type MemberRef = string | { member_id?: string | null } | null | undefined;

function includesMember(refs: readonly MemberRef[] | null | undefined, myId: string): boolean {
  if (!refs) return false;
  return refs.some((r) => (typeof r === "string" ? r : r?.member_id) === myId);
}

/**
 * The membership a topic must carry to be split. Both fields accept plain member
 * ids or the join rows themselves, mirroring how the page already filters
 * `exchange_experts` / `exchange_attendees` down to a box.
 */
export interface TopicMembership {
  /** Members who declared themselves an expert of this topic. */
  experts?: readonly MemberRef[] | null;
  /** Members following the topic (`exchange_attendees`, re-labeled in v4). */
  followers?: readonly MemberRef[] | null;
  /** Who suggested the topic (`exchange_boxes.created_by`); null for seeded ones. */
  created_by?: string | null;
}

/**
 * Split topics into the "My topics" tab (following ∨ expert ∨ creator) and
 * "Browse" (the rest), preserving input order in both. Creator counts so a topic
 * you just suggested doesn't vanish into Browse. A falsy `myId` puts everything in
 * `browse`.
 */
export function splitTopics<T extends TopicMembership>(
  boxes: readonly T[],
  myId: string | null | undefined,
): { mine: T[]; browse: T[] } {
  const mine: T[] = [];
  const browse: T[] = [];
  for (const box of boxes ?? []) {
    const isMine =
      Boolean(myId) &&
      (includesMember(box.followers, myId!) ||
        includesMember(box.experts, myId!) ||
        box.created_by === myId);
    (isMine ? mine : browse).push(box);
  }
  return { mine, browse };
}

/** One subject bucket in the Browse tab. `subjectId` is null for unfiled topics. */
export interface SubjectGroup<T> {
  subjectId: string | null;
  /** Display label — the resolved subject name, or "Other" when unfiled. */
  label: string;
  boxes: T[];
}

/** Label used for topics with no `subject_id` (expertise topics, mostly). */
const NO_SUBJECT_LABEL = "Other";

/**
 * A box as `groupBySubject` sees it: the row's `subject_id` plus, optionally,
 * the resolved name the page already puts on its view model.
 */
export interface SubjectRef {
  subject_id?: string | null;
  subjectName?: string | null;
}

/**
 * Group topics by subject for the Browse tab. Named subjects sort alphabetically
 * by label (then by id, so two same-named subjects stay deterministic); the
 * unfiled bucket sorts last. Input order is preserved within each group.
 */
export function groupBySubject<T extends SubjectRef>(boxes: readonly T[]): SubjectGroup<T>[] {
  const groups = new Map<string, SubjectGroup<T>>();
  for (const box of boxes ?? []) {
    const subjectId = box.subject_id ?? null;
    const key = subjectId ?? "";
    let group = groups.get(key);
    if (!group) {
      group = { subjectId, label: box.subjectName || NO_SUBJECT_LABEL, boxes: [] };
      groups.set(key, group);
    } else if (group.label === NO_SUBJECT_LABEL && subjectId && box.subjectName) {
      // A later row in the same subject carries the name the first one lacked.
      group.label = box.subjectName;
    }
    group.boxes.push(box);
  }
  return [...groups.values()].sort((a, b) => {
    if ((a.subjectId === null) !== (b.subjectId === null)) return a.subjectId === null ? 1 : -1;
    const byLabel = a.label.localeCompare(b.label);
    if (byLabel !== 0) return byLabel;
    return (a.subjectId ?? "").localeCompare(b.subjectId ?? "");
  });
}

/**
 * Validate an optional per-topic group-chat link (§6 `setBoxWhatsapp`). Any
 * `https://` URL passes — `https://chat.whatsapp.com/<invite>` is the expected
 * shape but cohorts also use Signal and other chat invites — while empty input, other
 * schemes (`http:`, `javascript:`, `whatsapp:`) and unparseable strings fail.
 *
 * Distinct from `src/lib/whatsapp.ts`, which validates a member's personal phone
 * number for a `wa.me` deep link; this is a group-invite URL on a topic.
 */
export function isValidWhatsappUrl(url: string): boolean {
  const raw = String(url ?? "").trim();
  if (!raw) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  return parsed.protocol === "https:" && Boolean(parsed.hostname);
}

// --------------------------------------------------------------------------
// v4 §6 — who gets the calendar invite for a session, and who just gets told.
// --------------------------------------------------------------------------

/** Normalise a mixed list of member ids / join rows to a clean id list. */
function memberIds(refs: readonly MemberRef[] | null | undefined): string[] {
  const out: string[] = [];
  for (const ref of refs ?? []) {
    const id = typeof ref === "string" ? ref : ref?.member_id;
    if (id) out.push(id);
  }
  return out;
}

/**
 * Split a session's audience into the two mailing lists v4 uses (§6, risk #3).
 *
 * Following a topic no longer implies an auto-invite — it means "tell me things
 * happen here." So:
 *   • `invite` — experts of the topic ∪ members who RSVP'd to THIS session.
 *     These get the .ics REQUEST/CANCEL and land on the calendar.
 *   • `notify` — followers who did NOT end up in `invite`. They get a lighter,
 *     .ics-free "a session is scheduled — RSVP to get the invite" note.
 *
 * Both lists are deduped and `notify` is disjoint from `invite`, so nobody is
 * emailed twice and a follower who is also an expert/RSVP gets the invite only.
 * Input order is preserved (experts before RSVPs) so the recipient list — and
 * therefore the .ics ATTENDEE order — is stable across runs.
 */
export function partitionSessionRecipients(args: {
  /** Experts of the topic (`exchange_experts`) — always invited. */
  experts?: readonly MemberRef[] | null;
  /** Members who RSVP'd to this session (`exchange_session_rsvps`). */
  rsvps?: readonly MemberRef[] | null;
  /** Topic followers (`exchange_attendees`) — notified, not invited. */
  followers?: readonly MemberRef[] | null;
}): { invite: string[]; notify: string[] } {
  const invite: string[] = [];
  const seen = new Set<string>();
  for (const id of [...memberIds(args.experts), ...memberIds(args.rsvps)]) {
    if (seen.has(id)) continue;
    seen.add(id);
    invite.push(id);
  }

  const notify: string[] = [];
  const notified = new Set<string>();
  for (const id of memberIds(args.followers)) {
    if (seen.has(id) || notified.has(id)) continue;
    notified.add(id);
    notify.push(id);
  }

  return { invite, notify };
}

