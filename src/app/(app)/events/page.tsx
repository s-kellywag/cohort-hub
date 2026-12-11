import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { whatsappLink } from "@/lib/whatsapp";
import type { EventRow, RsvpRow } from "@/lib/db/types";
import { EventForm } from "./EventForm";
import { deleteEvent, toggleGoing } from "./actions";

export const metadata = { title: "Social events" };

export default async function EventsPage() {
  const member = await requirePageEnabled("/events");
  const supabase = await createClient();

  // Upcoming events (from now), plus all RSVPs for headcounts + my status.
  const nowIso = new Date().toISOString();
  const { data: eventsData } = await supabase
    .from("events")
    .select("id, title, description, location, starts_at, ends_at, is_virtual, created_by, created_at, whatsapp")
    .gte("starts_at", nowIso)
    .order("starts_at", { ascending: true });
  const events = (eventsData ?? []) as EventRow[];

  const ids = events.map((e) => e.id);
  let rsvps: RsvpRow[] = [];
  if (ids.length > 0) {
    const { data } = await supabase
      .from("rsvps")
      .select("id, subject_type, subject_id, member_id, status, created_at")
      .eq("subject_type", "event")
      .eq("status", "going")
      .in("subject_id", ids);
    rsvps = (data ?? []) as RsvpRow[];
  }

  // Names for organizers and attendees. cohort_members leaves out archived
  // people, so they are neither listed nor counted as going.
  const peopleIds = [...new Set([...rsvps.map((r) => r.member_id), ...events.map((e) => e.created_by)])];
  const names = new Map<string, string>();
  if (peopleIds.length > 0) {
    const { data } = await supabase.from("cohort_members").select("id, name").in("id", peopleIds);
    for (const p of (data ?? []) as { id: string; name: string | null }[]) names.set(p.id, p.name || "A classmate");
  }

  const goingNames = new Map<string, string[]>();
  const iAmGoing = new Set<string>();
  for (const r of rsvps) {
    if (r.member_id === member.id) iAmGoing.add(r.subject_id);
    const n = r.member_id === member.id ? "You" : names.get(r.member_id);
    if (!n) continue;
    goingNames.set(r.subject_id, [...(goingNames.get(r.subject_id) ?? []), n]);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Social events</h1>
          <p className="mt-1 text-sm text-[#5A656B]">
            Cohort-wide events — virtual and in-person. Residential-week meetups
            live on the Trips page.
          </p>
        </div>
        <EventForm />
      </div>

      {events.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          No upcoming events yet. Be the first to create one!
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {events.map((e) => {
            const who = (goingNames.get(e.id) ?? []).sort((a, b) => (a === "You" ? -1 : b === "You" ? 1 : a.localeCompare(b)));
            const count = who.length;
            const organizer = e.created_by === member.id ? "you" : names.get(e.created_by);
            const going = iAmGoing.has(e.id);
            const canManage = e.created_by === member.id || member.role === "admin";
            const waLink = whatsappLink(e.whatsapp);
            return (
              <li
                key={e.id}
                className="rounded-2xl border border-[#E5E9EB] bg-white p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-display font-semibold text-[#0E151B]">
                      {e.is_virtual ? "💻 " : "📍 "}
                      {e.title}
                    </h3>
                    <p className="mt-1 text-sm text-[#5A656B]">
                      {formatDateTime(e.starts_at)}
                      {e.ends_at ? ` – ${formatTime(e.ends_at)}` : ""}
                      {e.location ? ` · ${e.location}` : ""}
                    </p>
                    {organizer ? (
                      <p className="mt-1 text-xs text-[#9AA2A6]">Organized by {organizer}</p>
                    ) : null}
                    {e.description ? (
                      <p className="mt-2 whitespace-pre-line text-sm text-[#1E262C]">{e.description}</p>
                    ) : (
                      <p className="mt-2 text-sm italic text-[#9AA2A6]">No details added yet.</p>
                    )}
                    {count > 0 ? (
                      <details className="mt-2 text-sm">
                        <summary className="cursor-pointer font-semibold text-[#023069]">
                          Who&apos;s going ({count})
                        </summary>
                        <p className="mt-1 text-[#5A656B]">{who.join(", ")}</p>
                      </details>
                    ) : null}
                  </div>
                  <div className="flex flex-col items-end gap-2">
                    <form action={toggleGoing}>
                      <input type="hidden" name="eventId" value={e.id} />
                      <button
                        type="submit"
                        className={`rounded-[10px] px-4 py-2 text-sm font-semibold ${
                          going
                            ? "bg-[#023069] text-white hover:bg-[#02214A]"
                            : "border border-[#D6DBDE] bg-white text-[#023069] hover:bg-[#E7EDF1]"
                        }`}
                      >
                        {going ? "✓ Going" : "I'm going"}
                      </button>
                    </form>
                    <span className="text-xs text-[#9AA2A6]">
                      {count} {count === 1 ? "person" : "people"} going
                    </span>
                    {waLink ? (
                      <a
                        href={waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#023069] hover:text-[#02214A]"
                      >
                        💬 WhatsApp organizer
                      </a>
                    ) : null}
                  </div>
                </div>
                {canManage ? (
                  <div className="mt-3 flex items-center gap-4 border-t border-[#EEF1F2] pt-3">
                    <EventForm event={e} />
                    <form action={deleteEvent}>
                      <input type="hidden" name="eventId" value={e.id} />
                      <button
                        type="submit"
                        className="text-xs text-[#C0392B] hover:text-[#a32f22]"
                      >
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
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

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}
