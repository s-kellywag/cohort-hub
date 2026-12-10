import "server-only";

import { createClient } from "@/lib/db/server";
import { getLmsConfig } from "@/lib/config";
import { exchangeSessionEventId, iconForBox, platformLabel } from "@/lib/expertise-exchange";
import { getSurveyCalendarEvents } from "@/lib/surveys-server";
import { LmsCalendarSource } from "./lms";
import { addDays, currentWeekRange } from "./dates";
import type { CalEvent } from "./types";
import type { EventRow, KeyDateRow, ResidentialRow } from "@/lib/db/types";

export type { CalEvent } from "./types";

/** Default session length for the derived calendar block (matches the .ics). */
const EXCHANGE_SESSION_MS = 60 * 60 * 1000;

/**
 * Resolve which LMS feed to use for a member: their own (the cohort is split into
 * groups with different calendars), falling back to a global default if set.
 */
export async function getEffectiveLmsIcsUrl(
  memberIcsUrl: string | null | undefined,
): Promise<string> {
  if (memberIcsUrl && memberIcsUrl.trim()) return memberIcsUrl.trim();
  const { icsUrl } = await getLmsConfig();
  return icsUrl;
}

/** LMS feed events within a window for a specific feed URL (empty if none). */
export async function getLmsEvents(
  start: Date,
  end: Date,
  icsUrl: string,
): Promise<CalEvent[]> {
  return new LmsCalendarSource(icsUrl).fetchEvents(start, end);
}

/** Cohort social events within a window. */
export async function getSocialEvents(start: Date, end: Date): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("events")
    .select("id, title, description, location, starts_at, ends_at, is_virtual, created_by, created_at, whatsapp")
    .gte("starts_at", start.toISOString())
    .lte("starts_at", end.toISOString())
    .order("starts_at", { ascending: true });

  return ((data ?? []) as EventRow[]).map((e) => ({
    id: `social:${e.id}`,
    title: e.title,
    start: e.starts_at,
    end: e.ends_at ?? undefined,
    allDay: false,
    location: e.is_virtual ? "Virtual" : e.location ?? undefined,
    source: "social" as const,
  }));
}

/** Trips as all-day background spans (for visual anchoring). */
export async function getResidentialEvents(): Promise<CalEvent[]> {
  const rows = await getResidentials();
  return rows.map((r) => ({
    id: `residential:${r.id}`,
    title: r.name,
    start: r.start_date,
    // FullCalendar treats all-day end as exclusive; add a day to cover end_date.
    end: addDays(r.end_date, 1),
    allDay: true,
    location: r.location ?? undefined,
    source: "residential" as const,
  }));
}

/** Raw residential rows (for dashboard anchors etc.). */
export async function getResidentials(): Promise<ResidentialRow[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("residentials")
    .select("id, name, location, start_date, end_date, sort_order, created_at")
    .order("start_date", { ascending: true });
  return (data ?? []) as ResidentialRow[];
}

/**
 * Governance events for the calendar: admin meetings (where reps take topics).
 * Topics themselves have no date, so meetings are how "topics up for voting"
 * surface on the calendar.
 */
export async function getGovernanceEvents(): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data: meetings } = await supabase
    .from("admin_meetings")
    .select("id, title, meeting_date");

  const out: CalEvent[] = [];
  for (const m of (meetings ?? []) as { id: string; title: string; meeting_date: string | null }[]) {
    if (!m.meeting_date) continue;
    out.push({
      id: `meeting:${m.id}`,
      title: `📋 ${m.title}`,
      start: m.meeting_date,
      end: addDays(m.meeting_date, 1),
      allDay: true,
      source: "governance",
    });
  }
  return out;
}

/** Key academic dates (exams, module starts) as all-day calendar events. */
export async function getKeyDateEvents(): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("key_dates")
    .select("id, title, course, date, type, is_residential, created_at");
  return ((data ?? []) as KeyDateRow[]).map((k) => ({
    id: `keydate:${k.id}`,
    title: `${k.type === "Exam" ? "📝 " : "📌 "}${k.title}`,
    start: k.date,
    end: addDays(k.date, 1),
    allDay: true,
    source: "lms",
  }));
}

/**
 * Scheduled Expertise Exchange sessions as calendar events (a new source).
 * Derived at read-time from exchange_sessions filtered to `status = 'confirmed'`
 * so the calendar self-syncs: a reschedule moves the (stable)
 * `exchange:<session_id>` event, a cancel drops it, a re-book brings it back.
 * Since v4 a topic has MANY sessions, and each one is its own event that moves
 * and cancels independently. Window-filtered on the confirmed date's start. The
 * link is kept in `url` (opened in a new tab by the calendar); in-person
 * sessions show their `location` instead of a platform name.
 */
export async function getExchangeSessionEvents(start: Date, end: Date): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("exchange_sessions")
    .select(
      "id, box_id, meeting_url, meeting_platform, location, status, " +
        "confirmed_date:exchange_dates!confirmed_date_id(starts_at), " +
        "box:exchange_boxes!box_id(name, kind)",
    )
    .eq("status", "confirmed");

  const rows = (data ?? []) as unknown as {
    id: string;
    box_id: string;
    meeting_url: string | null;
    meeting_platform: string;
    location: string | null;
    confirmed_date: { starts_at: string } | null;
    box: { name: string; kind: "expertise" | "squad" } | null;
  }[];

  const startMs = start.getTime();
  const endMs = end.getTime();
  const out: CalEvent[] = [];
  for (const r of rows) {
    if (!r.confirmed_date || !r.box) continue;
    const startIso = r.confirmed_date.starts_at;
    const t = Date.parse(startIso);
    if (Number.isNaN(t) || t < startMs || t > endMs) continue;
    out.push({
      // Per session → each of a topic's sessions moves/cancels on its own.
      id: exchangeSessionEventId(r.id),
      title: `${iconForBox(r.box.name, r.box.kind)} ${r.box.name}`,
      start: startIso,
      end: new Date(t + EXCHANGE_SESSION_MS).toISOString(),
      allDay: false,
      location: r.location ?? platformLabel(r.meeting_platform),
      url: r.meeting_url ?? undefined,
      source: "exchange",
    });
  }
  return out;
}

/** Everything for the main calendar view. */
export async function getCalendarEvents(
  start: Date,
  end: Date,
  lmsIcsUrl: string,
  opts: { includeSurveys?: boolean } = {},
): Promise<CalEvent[]> {
  const [lms, social, residentials, governance, keyDates, exchange, surveys] = await Promise.all([
    getLmsEvents(start, end, lmsIcsUrl),
    getSocialEvents(start, end),
    getResidentialEvents(),
    getGovernanceEvents(),
    getKeyDateEvents(),
    getExchangeSessionEvents(start, end),
    // Survey closing times — only when the Surveys page is visible to the viewer.
    opts.includeSurveys ? getSurveyCalendarEvents() : Promise.resolve([] as CalEvent[]),
  ]);
  return [...residentials, ...governance, ...surveys, ...keyDates, ...lms, ...social, ...exchange];
}

/** Next N upcoming key dates (today onward). For the dashboard's at-a-glance view. */
export async function getUpcomingKeyDates(limit = 3): Promise<KeyDateRow[]> {
  const supabase = await createClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await supabase
    .from("key_dates")
    .select("id, title, course, date, type, is_residential, created_at")
    .gte("date", today)
    .order("date", { ascending: true })
    .limit(limit);
  return (data ?? []) as KeyDateRow[];
}

/**
 * Upcoming LMS events for the rest of the current week (Mon–Sun) — the dashboard
 * "this week" panel. Events that have already ended drop off, so the tile shrinks
 * day by day as classes pass (the dashboard renders fresh per request).
 */
export async function getThisWeekLmsEvents(lmsIcsUrl: string): Promise<CalEvent[]> {
  const { start, end } = currentWeekRange();
  const events = await getLmsEvents(start, end, lmsIcsUrl);
  const nowMs = new Date().getTime();
  return events
    .filter((e) => {
      const startMs = new Date(e.start).getTime();
      const endMs = e.end ? new Date(e.end).getTime() : startMs;
      // Within this week, and not yet finished.
      return startMs <= end.getTime() && endMs >= nowMs;
    })
    .sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime());
}
