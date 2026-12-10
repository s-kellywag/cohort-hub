"use client";

import { useMemo } from "react";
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

const RESIDENTIAL_BG = "#E3EDF5"; // soft blue background highlight for trip weeks

export function CohortCalendar({ events }: { events: CalEvent[] }) {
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
            extendedProps: { source: e.source, location: e.location },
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
          extendedProps: { source: e.source, location: e.location, url: e.url },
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
        eventClick={(info) => {
          // Never let a click navigate in-app (the source of the 404). Only open
          // a genuine external http(s) link, and do it in a new tab.
          info.jsEvent.preventDefault();
          const url = info.event.extendedProps.url as string | undefined;
          if (url && /^https?:\/\//i.test(url)) {
            window.open(url, "_blank", "noopener,noreferrer");
          }
        }}
      />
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
