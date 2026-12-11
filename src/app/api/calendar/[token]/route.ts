import { type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/db/admin";
import { SITE } from "@/config/site";
import { exchangeSessionUid } from "@/lib/expertise-exchange";
import { buildIcs, type IcsEvent } from "@/lib/ics";

// Always run fresh; never statically cached.
export const dynamic = "force-dynamic";

/**
 * Private per-member calendar subscribe feed (cohort social + trip events).
 *
 * This is the ONE route intentionally reachable without an interactive session —
 * external calendar apps (Apple/Outlook/Google) can't log in. It's authorized by
 * an unguessable, per-member, revocable token (`members.calendar_token`), and
 * exposes only event titles/times/locations. See proxy.ts (allowed path) and the
 * "Sync cohort events" section in docs. Members rotate the token from /profile.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[a-f0-9]{32,128}$/.test(token)) {
    return new Response("Not found", { status: 404 });
  }

  const admin = createAdminClient();
  const { data: member } = await admin
    .from("members")
    .select("id, cohort_id")
    .eq("calendar_token", token)
    .is("archived_at", null)
    .maybeSingle();
  if (!member) {
    return new Response("Not found", { status: 404 });
  }
  const cohort = member.cohort_id as string;
  if (!/^[0-9a-f-]{36}$/i.test(cohort)) {
    return new Response("Not found", { status: 404 });
  }

  const [{ data: social }, { data: rEvents }, { data: residentials }, { data: meetings }, { data: keyDates }, { data: exchange }] =
    await Promise.all([
      // The service key skips access rules, so every read is limited here to
      // the member's cohort (plus events shared with every cohort).
      admin
        .from("events")
        .select("id, title, description, location, starts_at, ends_at, is_virtual, created_by")
        .or(`cohort_id.is.null,cohort_id.eq.${cohort}`),
      admin
        .from("residential_events")
        .select("id, title, description, place, starts_at, created_by, residentials!inner(cohort_id)")
        .or(`cohort_id.is.null,cohort_id.eq.${cohort}`, { referencedTable: "residentials" }),
      admin.from("residentials").select("id, name, location, start_date, end_date").or(`cohort_id.is.null,cohort_id.eq.${cohort}`),
      admin.from("admin_meetings").select("id, title, meeting_date").eq("cohort_id", cohort),
      admin.from("key_dates").select("id, title, date, type").or(`cohort_id.is.null,cohort_id.eq.${cohort}`),
      admin
        .from("exchange_sessions")
        .select(
          "id, meeting_url, location, sequence, confirmed_date:exchange_dates!confirmed_date_id(starts_at), box:exchange_boxes!box_id(name)",
        )
        .eq("status", "confirmed"),
    ]);

  // Archived members' events are hidden everywhere, feed included; this route
  // reads with the service key, so filter here as the access rules would.
  const { data: archivedRows } = await admin.from("members").select("id").not("archived_at", "is", null);
  const archived = new Set(((archivedRows ?? []) as { id: string }[]).map((m) => m.id));

  const events: IcsEvent[] = [];

  for (const s of (social ?? []).filter((x) => !archived.has(x.created_by as string))) {
    events.push({
      uid: `social-${s.id}@cohort-hub`,
      title: s.title as string,
      start: s.starts_at as string,
      end: (s.ends_at as string) ?? undefined,
      allDay: false,
      location: s.is_virtual ? "Virtual" : ((s.location as string) ?? undefined),
      description: (s.description as string) ?? undefined,
    });
  }
  for (const e of (rEvents ?? []).filter((x) => !archived.has(x.created_by as string))) {
    events.push({
      uid: `resevent-${e.id}@cohort-hub`,
      title: e.title as string,
      start: e.starts_at as string,
      allDay: false,
      location: (e.place as string) ?? undefined,
      description: (e.description as string) ?? undefined,
    });
  }
  for (const r of residentials ?? []) {
    events.push({
      uid: `residential-${r.id}@cohort-hub`,
      title: `🏫 ${r.name as string}`,
      start: r.start_date as string,
      end: addDay(r.end_date as string), // all-day DTEND is exclusive
      allDay: true,
      location: (r.location as string) ?? undefined,
    });
  }
  for (const m of meetings ?? []) {
    if (!m.meeting_date) continue;
    events.push({
      uid: `meeting-${m.id}@cohort-hub`,
      title: `📋 ${m.title as string}`,
      start: m.meeting_date as string,
      end: addDay(m.meeting_date as string),
      allDay: true,
    });
  }
  for (const k of keyDates ?? []) {
    events.push({
      uid: `keydate-${k.id}@cohort-hub`,
      title: `${k.type === "Exam" ? "📝 " : "📌 "}${k.title as string}`,
      start: k.date as string,
      end: addDay(k.date as string),
      allDay: true,
    });
  }
  // Scheduled Expertise Exchange sessions — same UID + SEQUENCE as the emailed
  // invites so subscribers stay in lockstep as sessions move/cancel. Keyed per
  // SESSION (v4): one topic can have several, each moving independently.
  for (const s of (exchange ?? []) as unknown as {
    id: string;
    meeting_url: string | null;
    location: string | null;
    sequence: number;
    confirmed_date: { starts_at: string } | null;
    box: { name: string } | null;
  }[]) {
    if (!s.confirmed_date || !s.box) continue;
    const startIso = s.confirmed_date.starts_at;
    events.push({
      uid: exchangeSessionUid(s.id),
      title: `Expertise Exchange: ${s.box.name}`,
      start: startIso,
      end: new Date(new Date(startIso).getTime() + 60 * 60 * 1000).toISOString(),
      allDay: false,
      location: s.location ?? s.meeting_url ?? undefined,
      description: `Peer session for "${s.box.name}" via ${SITE.appName}.`,
      sequence: s.sequence,
    });
  }

  const ics = buildIcs(
    `${SITE.appName} events`,
    events,
    new Date().toISOString(),
  );

  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="cohort-hub.ics"',
      "Cache-Control": "public, max-age=3600",
    },
  });
}

function addDay(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
