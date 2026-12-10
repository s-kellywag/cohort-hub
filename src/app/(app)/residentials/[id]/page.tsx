import Link from "next/link";
import { notFound } from "next/navigation";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { nameMap } from "@/lib/display";
import { whatsappLink } from "@/lib/whatsapp";
import type {
  CohortMemberRow,
  ResidentialEventRow,
  ResidentialRow,
  RsvpRow,
  StayRow,
} from "@/lib/db/types";
import { StayForm } from "../StayForm";
import { ResidentialEventForm } from "../ResidentialEventForm";
import {
  deleteResidentialEvent,
  deleteStay,
  toggleResidentialGoing,
} from "../actions";

export default async function ResidentialWeekPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const member = await requireMember();
  const supabase = await createClient();

  const { data: residential } = await supabase
    .from("residentials")
    .select("id, name, location, start_date, end_date, sort_order, created_at")
    .eq("id", id)
    .maybeSingle();
  if (!residential) notFound();
  const week = residential as ResidentialRow;

  const [{ data: staysData }, { data: eventsData }, { data: namesData }] =
    await Promise.all([
      supabase
        .from("stays")
        .select("id, residential_id, member_id, place, check_in, check_out, open_to_share, notes, created_at")
        .eq("residential_id", id),
      supabase
        .from("residential_events")
        .select("id, residential_id, title, description, place, starts_at, headcount_cap, whatsapp, created_by, created_at")
        .eq("residential_id", id)
        .order("starts_at", { ascending: true }),
      supabase.from("cohort_members").select("id, name, whatsapp"),
    ]);

  const stays = (staysData ?? []) as StayRow[];
  const events = (eventsData ?? []) as ResidentialEventRow[];
  const cohortMembers = (namesData ?? []) as CohortMemberRow[];
  const names = nameMap(cohortMembers);
  const whatsappByMember = new Map<string, string | null>(
    cohortMembers.map((m) => [m.id, m.whatsapp]),
  );

  const eventIds = events.map((e) => e.id);
  let rsvps: RsvpRow[] = [];
  if (eventIds.length > 0) {
    const { data } = await supabase
      .from("rsvps")
      .select("id, subject_type, subject_id, member_id, status, created_at")
      .eq("subject_type", "residential_event")
      .eq("status", "going")
      .in("subject_id", eventIds);
    rsvps = (data ?? []) as RsvpRow[];
  }
  const goingByEvent = new Map<string, string[]>();
  const iAmGoing = new Set<string>();
  for (const r of rsvps) {
    const arr = goingByEvent.get(r.subject_id) ?? [];
    arr.push(names.get(r.member_id) ?? "Someone");
    goingByEvent.set(r.subject_id, arr);
    if (r.member_id === member.id) iAmGoing.add(r.subject_id);
  }

  const myStay = stays.find((s) => s.member_id === member.id) ?? null;

  // Cluster stays by place (case-insensitive) to surface "N at the same hotel".
  const clusters = new Map<string, StayRow[]>();
  for (const s of stays) {
    const key = s.place.trim().toLowerCase();
    const arr = clusters.get(key) ?? [];
    arr.push(s);
    clusters.set(key, arr);
  }
  const clusterList = [...clusters.values()].sort((a, b) => b.length - a.length);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <Link href="/residentials" className="text-sm text-[#5A656B] hover:text-[#0E151B]">
          ← All trip weeks
        </Link>
        <h1 className="mt-2 font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">🏫 {week.name}</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          {formatRange(week.start_date, week.end_date)}
          {week.location ? ` · ${week.location}` : ""}
        </p>
      </div>

      {/* My stay */}
      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-1 font-display font-semibold text-[#0E151B]">
          {myStay ? "Your stay" : "Post where you're staying"}
        </h2>
        <p className="mb-3 text-xs text-[#9AA2A6]">
          Helps classmates find you, share rides, or split a place.
        </p>
        <StayForm residentialId={id} existing={myStay} />
        {myStay ? (
          <form action={deleteStay} className="mt-3">
            <input type="hidden" name="id" value={myStay.id} />
            <input type="hidden" name="residential_id" value={id} />
            <button type="submit" className="text-xs text-[#C0392B] hover:opacity-80">
              Remove my stay
            </button>
          </form>
        ) : null}
      </section>

      {/* Accommodation overview */}
      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-3 font-display font-semibold text-[#0E151B]">
          Who&apos;s staying where ({stays.length})
        </h2>
        {stays.length === 0 ? (
          <p className="text-sm text-[#9AA2A6]">
            No one has posted a stay yet — be the first above.
          </p>
        ) : (
          <ul className="flex flex-col gap-4">
            {clusterList.map((group) => (
              <li key={group[0].place.toLowerCase()}>
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#1E262C]">{group[0].place}</span>
                  {group.length > 1 ? (
                    <span className="rounded-full bg-[#FBF6EE] px-2 py-0.5 text-xs font-medium text-[#B0792E]">
                      {group.length} here
                    </span>
                  ) : null}
                </div>
                <ul className="mt-1 space-y-1">
                  {group.map((s) => {
                    const stayWa = whatsappLink(whatsappByMember.get(s.member_id));
                    return (
                    <li key={s.id} className="text-sm text-[#5A656B]">
                      {names.get(s.member_id) ?? "Someone"}
                      {stayWa ? (
                        <a
                          href={stayWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 text-xs font-medium text-[#023069] hover:opacity-80"
                        >
                          💬 WhatsApp
                        </a>
                      ) : null}
                      {s.open_to_share ? (
                        <span className="ml-2 rounded-full bg-[#E7EDF1] px-2 py-0.5 text-xs text-[#023069]">
                          open to sharing
                        </span>
                      ) : null}
                      {s.check_in || s.check_out ? (
                        <span className="text-[#9AA2A6]">
                          {" "}
                          · {s.check_in ?? "?"} → {s.check_out ?? "?"}
                        </span>
                      ) : null}
                      {s.notes ? (
                        <span className="text-[#9AA2A6]"> · {s.notes}</span>
                      ) : null}
                    </li>
                    );
                  })}
                </ul>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* In-person gatherings */}
      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-display font-semibold text-[#0E151B]">
            Gatherings this week ({events.length})
          </h2>
          <ResidentialEventForm residentialId={id} />
        </div>
        {events.length === 0 ? (
          <p className="text-sm text-[#9AA2A6]">
            Nothing planned yet — propose a dinner, study session, or day trip.
          </p>
        ) : (
          <ul className="flex flex-col gap-3">
            {events.map((e) => {
              const going = goingByEvent.get(e.id) ?? [];
              const isGoing = iAmGoing.has(e.id);
              const full = e.headcount_cap ? going.length >= e.headcount_cap && !isGoing : false;
              const canDelete = e.created_by === member.id || member.role === "admin";
              const eventWa = whatsappLink(e.whatsapp);
              return (
                <li key={e.id} className="rounded-xl border border-[#E5E9EB] p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="font-display font-semibold text-[#0E151B]">{e.title}</h3>
                      <p className="mt-1 text-sm text-[#5A656B]">
                        {formatDateTime(e.starts_at)}
                        {e.place ? ` · ${e.place}` : ""}
                      </p>
                      {e.description ? (
                        <p className="mt-2 text-sm text-[#5A656B]">{e.description}</p>
                      ) : null}
                      {going.length > 0 ? (
                        <p className="mt-2 text-xs text-[#5A656B]">
                          Going: {going.join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-end gap-2">
                      <form action={toggleResidentialGoing}>
                        <input type="hidden" name="eventId" value={e.id} />
                        <input type="hidden" name="residential_id" value={id} />
                        <button
                          type="submit"
                          disabled={full}
                          className={`rounded-[10px] px-4 py-2 text-sm font-semibold ${
                            isGoing
                              ? "bg-[#023069] text-white hover:bg-[#02214A]"
                              : full
                                ? "cursor-not-allowed border border-[#E5E9EB] text-[#9AA2A6]"
                                : "border border-[#D6DBDE] bg-white text-[#023069] hover:bg-[#E7EDF1]"
                          }`}
                        >
                          {isGoing ? "✓ Going" : full ? "Full" : "I'm going"}
                        </button>
                      </form>
                      <span className="text-xs text-[#9AA2A6]">
                        {going.length}
                        {e.headcount_cap ? ` / ${e.headcount_cap}` : ""} going
                      </span>
                      {eventWa ? (
                        <a
                          href={eventWa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs font-medium text-[#023069] hover:opacity-80"
                        >
                          💬 WhatsApp
                        </a>
                      ) : null}
                      {canDelete ? (
                        <form action={deleteResidentialEvent}>
                          <input type="hidden" name="id" value={e.id} />
                          <input type="hidden" name="residential_id" value={id} />
                          <button
                            type="submit"
                            className="text-xs text-[#C0392B] hover:opacity-80"
                          >
                            Delete
                          </button>
                        </form>
                      ) : null}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function formatRange(start: string, end: string): string {
  const s = new Date(`${start}T00:00:00`);
  const e = new Date(`${end}T00:00:00`);
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" };
  return `${s.toLocaleDateString(undefined, opts)} – ${e.toLocaleDateString(undefined, { ...opts, year: "numeric" })}`;
}

function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
