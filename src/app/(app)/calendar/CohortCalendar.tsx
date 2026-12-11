"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import listPlugin from "@fullcalendar/list";
import type { EventInput } from "@fullcalendar/core";
import type { CalEvent } from "@/lib/calendar/types";

// Canonical category palette from the design system.
const SOURCE_COLORS: Record<CalEvent["source"], string> = {
  lms: "#023069", // academic: brand blue
  social: "#D98B3E", // social — warm orange
  residential: "#3E7CB1", // trip week — blue
  governance: "#8A6FB0", // voting / reps meetings — purple
  exchange: "#C0483B", // expertise exchange sessions: terracotta
};

const SOURCE_LABELS: Record<CalEvent["source"], string> = {
  lms: "LMS / academic",
  social: "Social event",
  residential: "Trip",
  governance: "Voting, surveys & reps meetings",
  exchange: "Expertise Exchange",
};

interface Picked {
  title: string;
  source: CalEvent["source"];
  start: Date | null;
  end: Date | null;
  allDay: boolean;
  location?: string;
  url?: string;
}

const RESIDENTIAL_BG = "#E3EDF5"; // soft blue background highlight for trip weeks

export function CohortCalendar({ events }: { events: CalEvent[] }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const fcEvents = useMemo<EventInput[]>(
    () =>
      events.map((e) => {
        if (e.source === "residential") {
          // Render trip weeks as a soft background highlight + a label.
          return {
            id: e.id,
            title: `🏫 ${e.title}`,
            start: e.start,
            end: e.end,
            allDay: true,
            display: "background",
            backgroundColor: RESIDENTIAL_BG,
            extendedProps: { source: e.source, location: e.location, rawTitle: e.title },
          };
        }
        return {
          id: e.id,
          title: e.title,
          start: e.start,
          end: e.end,
          allDay: e.allDay,
          backgroundColor: SOURCE_COLORS[e.source],
          borderColor: SOURCE_COLORS[e.source],
          // NB: url is NOT set as a FullCalendar prop — that triggers same-tab
          // navigation, which 404s for LMS feed entries with a relative URL. We
          // keep it in extendedProps and open only absolute links, in a new tab.
          extendedProps: { source: e.source, location: e.location, url: e.url, rawTitle: e.title },
        };
      }),
    [events],
  );

  return (
    <div className="fc-cohort rounded-2xl border border-[#E5E9EB] bg-white p-3 text-sm">
      <FullCalendar
        plugins={[dayGridPlugin, timeGridPlugin, listPlugin]}
        initialView="dayGridMonth"
        headerToolbar={{
          left: "prev,next today",
          center: "title",
          right: "dayGridMonth,timeGridWeek,listMonth",
        }}
        height="auto"
        events={fcEvents}
        nowIndicator
        weekNumbers={false}
        dayMaxEvents={3}
        eventTimeFormat={{ hour: "numeric", minute: "2-digit", meridiem: "short" }}
        eventDidMount={(info) => {
          // Hover shows the full name when the calendar cuts it short.
          info.el.title = (info.event.extendedProps.rawTitle as string) ?? info.event.title;
        }}
        eventClick={(info) => {
          // Never navigate on click (relative LMS links 404); show details instead.
          info.jsEvent.preventDefault();
          const p = info.event.extendedProps;
          setPicked({
            title: (p.rawTitle as string) ?? info.event.title,
            source: p.source as CalEvent["source"],
            start: info.event.start,
            end: info.event.end,
            allDay: info.event.allDay,
            location: p.location as string | undefined,
            url: p.url as string | undefined,
          });
        }}
      />
      {picked ? <EventDetails picked={picked} onClose={() => setPicked(null)} /> : null}
      <div className="mt-3 flex flex-wrap gap-4 px-1 text-xs text-[#5A656B]">
        <Legend color={SOURCE_COLORS.lms} label="LMS / academic" />
        <Legend color={SOURCE_COLORS.social} label="Social events" />
        <Legend color={SOURCE_COLORS.governance} label="Voting, surveys & reps meetings" />
        <Legend color={SOURCE_COLORS.exchange} label="Expertise Exchange" />
        <Legend color={RESIDENTIAL_BG} label="Trip week" border={SOURCE_COLORS.residential} />
      </div>
    </div>
  );
}

function Legend({
  color,
  label,
  border,
}: {
  color: string;
  label: string;
  border?: string;
}) {
  return (
    <span className="flex items-center gap-1.5">
      <span
        className="inline-block h-3 w-3 rounded-sm"
        style={{ backgroundColor: color, border: border ? `1px solid ${border}` : undefined }}
      />
      {label}
    </span>
  );
}

function when(p: Picked): string {
  if (!p.start) return "";
  const day: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", year: "numeric" };
  const time: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
  if (p.allDay) {
    // All-day ends are exclusive: show the last day itself.
    const last = p.end ? new Date(p.end.getTime() - 86_400_000) : null;
    const a = p.start.toLocaleDateString(undefined, day);
    return last && last > p.start ? `${a} – ${last.toLocaleDateString(undefined, day)}` : a;
  }
  const a = `${p.start.toLocaleDateString(undefined, day)}, ${p.start.toLocaleTimeString(undefined, time)}`;
  return p.end ? `${a} – ${p.end.toLocaleTimeString(undefined, time)}` : a;
}

/** Details of the clicked calendar entry: full name, time, place and a link. */
function EventDetails({ picked, onClose }: { picked: Picked; onClose: () => void }) {
  const external = picked.url && /^https?:\/\//i.test(picked.url) ? picked.url : null;
  // In-hub links (e.g. /events) are safe to follow; LMS relative links are not.
  const internal = !external && picked.url?.startsWith("/") && picked.source !== "lms" ? picked.url : null;
  const fallback: Partial<Record<CalEvent["source"], string>> = {
    social: "/events",
    residential: "/residentials",
    exchange: "/expertise-exchange",
  };
  const page = internal ?? fallback[picked.source] ?? null;
  const ref = useRef<HTMLDivElement>(null);
  // The panel sits under the calendar: bring it into view on each click.
  useEffect(() => {
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [picked]);
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Event details"
      className="mt-3 rounded-xl border border-[#E5E9EB] bg-[#F7F8F9] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5A656B]">
            <span
              className="inline-block h-2.5 w-2.5 rounded-sm"
              style={{ backgroundColor: picked.source === "residential" ? SOURCE_COLORS.residential : SOURCE_COLORS[picked.source] }}
            />
            {SOURCE_LABELS[picked.source]}
          </p>
          <h3 className="mt-1 text-base font-semibold text-[#0E151B]">{picked.title}</h3>
          <p className="mt-1 text-sm text-[#1E262C]">{when(picked)}</p>
          {picked.location ? <p className="text-sm text-[#5A656B]">📍 {picked.location}</p> : null}
          <div className="mt-2 flex flex-wrap gap-3 text-sm font-semibold">
            {external ? (
              <a href={external} target="_blank" rel="noopener noreferrer" className="text-[#023069] hover:underline">
                Open link ↗
              </a>
            ) : null}
            {page ? (
              <Link href={page} className="text-[#023069] hover:underline">
                Go to {SOURCE_LABELS[picked.source].toLowerCase()} page →
              </Link>
            ) : null}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="rounded-md px-2 py-1 text-sm text-[#5A656B] hover:bg-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
