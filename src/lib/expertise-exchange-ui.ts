import type { SessionPhase } from "./expertise-exchange";

/**
 * Presentation-only helpers for the Expertise Exchange page (POR §8). Kept apart
 * from `expertise-exchange.ts` (the domain logic) because everything here exists
 * to answer "what does the collapsed card say, and in what order do the cards
 * appear" — questions the server actions never ask.
 */

/** The slice of a session view model the next-session chip reads. */
export interface ChipSession {
  phase: SessionPhase;
  /** ISO UTC start, or null while the session is still gathering dates. */
  startsAt: string | null;
  /** IANA zone the slot was proposed in, for the "their time" sub-line. */
  proposedZone: string | null;
  /** The session's candidate slate — only the live (non-withdrawn) ones count. */
  dates: readonly { withdrawn: boolean }[];
}

/**
 * What a collapsed topic card promises next. `none` deliberately carries no
 * copy: the card distinguishes "never met" from "nothing booked" using its own
 * past-session count.
 */
export type NextSessionChip =
  | { kind: "scheduled"; startsAt: string; proposedZone: string | null }
  | { kind: "voting"; dateCount: number }
  | { kind: "gathering" }
  | { kind: "none" };

/**
 * Summarise a topic's live sessions into the one chip a collapsed card shows.
 *
 * Precedence is "the most concrete commitment wins": a confirmed slot beats an
 * open vote, an open vote beats an empty session, and a topic with neither says
 * nothing. Cancelled sessions never win — a cancelled session is an absence of a
 * commitment, and re-booking it produces a scheduled one.
 *
 * @param sessions   The topic's live sessions (voting / scheduled / cancelled).
 * @param extraOpenDates Non-withdrawn candidate dates that belong to no session
 *   yet (pre-v4 rows), which are still votable and so still count as an open vote.
 */
export function nextSessionChip(
  sessions: readonly ChipSession[],
  extraOpenDates = 0,
): NextSessionChip {
  let soonest: ChipSession | null = null;
  let votingCount = 0;
  let votingSessions = 0;

  for (const s of sessions ?? []) {
    if (s.phase === "scheduled" && s.startsAt) {
      if (!soonest || Date.parse(s.startsAt) < Date.parse(soonest.startsAt!)) soonest = s;
    } else if (s.phase === "voting") {
      votingSessions += 1;
      votingCount += s.dates.filter((d) => !d.withdrawn).length;
    }
  }

  if (soonest) {
    return { kind: "scheduled", startsAt: soonest.startsAt!, proposedZone: soonest.proposedZone };
  }
  const open = votingCount + Math.max(0, extraOpenDates);
  if (open > 0) return { kind: "voting", dateCount: open };
  if (votingSessions > 0) return { kind: "gathering" };
  return { kind: "none" };
}

/** A topic as the "My topics" ordering sees it. */
export interface SortableTopic {
  nextSession: NextSessionChip;
  /** Displayed title — the alphabetical tie-break, so the order is stable. */
  displayTitle: string;
}

/** Chips in urgency order: something booked, then something being decided, then nothing. */
function chipRank(chip: NextSessionChip): number {
  switch (chip.kind) {
    case "scheduled":
      return 0;
    case "voting":
      return 1;
    case "gathering":
      return 2;
    default:
      return 3;
  }
}

/**
 * Order the "My topics" tab so the thing happening soonest is the thing you see
 * first: scheduled sessions by start time, then topics mid-vote, then quiet ones,
 * alphabetically within each band. Returns a new array — the input is untouched.
 */
export function sortTopicsBySoonestSession<T extends SortableTopic>(topics: readonly T[]): T[] {
  return [...(topics ?? [])].sort((a, b) => {
    const rank = chipRank(a.nextSession) - chipRank(b.nextSession);
    if (rank !== 0) return rank;
    if (a.nextSession.kind === "scheduled" && b.nextSession.kind === "scheduled") {
      const byStart = Date.parse(a.nextSession.startsAt) - Date.parse(b.nextSession.startsAt);
      if (byStart !== 0) return byStart;
    }
    return a.displayTitle.localeCompare(b.displayTitle);
  });
}

/**
 * Describe who a confirm / reschedule / cancel actually reaches, for the
 * `window.confirm` copy. In v4 the calendar invite goes to the people who RSVP'd
 * plus the topic's experts (POR §6) — not to everyone following — so the prompt
 * has to say so, or an expert will believe they've emailed the whole topic.
 *
 * The nudged group is described rather than counted: the card knows the follower
 * and RSVP counts but not how much the two sets overlap, and a confidently wrong
 * number is worse than no number.
 */
export function sessionAudienceLine(counts: {
  going: number;
  experts: number;
  followers: number;
}): string {
  const going = Math.max(0, counts.going);
  const experts = Math.max(0, counts.experts);
  const invited = going + experts;
  const head = `${invited} ${invited === 1 ? "person" : "people"} — ${going} who RSVP'd plus ${experts} expert${experts === 1 ? "" : "s"}`;
  return counts.followers > 0
    ? `${head}. Everyone else following the topic is notified to RSVP.`
    : `${head}.`;
}
