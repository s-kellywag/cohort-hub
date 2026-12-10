import "server-only";

import * as ical from "node-ical";
import type { VEvent } from "node-ical";
import type { CalEvent, CalendarSource } from "./types";
import { DEMO_LMS_ICS_URL } from "@/lib/demo/cohort";
import { demoLmsIcs } from "@/lib/demo/lms";

/** node-ical fields may be a bare string or a `{ val, params }` object. */
function asText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "val" in value) {
    return String((value as { val: unknown }).val ?? "");
  }
  return value == null ? "" : String(value);
}

/**
 * Read-only ingest of the LMS calendar from its ICS subscription URL (brief
 * §5.1). We fetch the feed ourselves (server-side, behind auth) and normalize to
 * CalEvent[]; the LMS is never written to. Recurrence, EXDATE, and overrides are
 * expanded by node-ical within the requested window.
 *
 * The fetch is cached so we don't hammer the LMS on every page load.
 */
export class LmsCalendarSource implements CalendarSource {
  constructor(private readonly icsUrl: string) {}

  async fetchEvents(rangeStart: Date, rangeEnd: Date): Promise<CalEvent[]> {
    if (!this.icsUrl) return [];

    let text: string;
    if (this.icsUrl === DEMO_LMS_ICS_URL) {
      // DEMO_MODE: a generated feed, parsed by the same code as a real one.
      text = demoLmsIcs();
    } else try {
      const res = await fetch(this.icsUrl, {
        // Revalidate at most every 30 minutes; LMS schedules don't change by the second.
        next: { revalidate: 1800 },
      });
      if (!res.ok) {
        console.error(`[lms] ICS fetch failed: ${res.status}`);
        return [];
      }
      text = await res.text();
    } catch (err) {
      console.error("[lms] ICS fetch error:", err);
      return [];
    }

    let parsed: ical.CalendarResponse;
    try {
      parsed = ical.sync.parseICS(text);
    } catch (err) {
      console.error("[lms] ICS parse error:", err);
      return [];
    }

    const out: CalEvent[] = [];
    for (const value of Object.values(parsed)) {
      if (!value || (value as { type?: string }).type !== "VEVENT") continue;
      const vevent = value as VEvent;

      let instances: ical.EventInstance[];
      try {
        instances = ical.expandRecurringEvent(vevent, {
          from: rangeStart,
          to: rangeEnd,
          expandOngoing: true,
        });
      } catch {
        continue;
      }

      for (const inst of instances) {
        const title = asText(inst.summary) || "Untitled";
        const location = asText(vevent.location) || undefined;
        out.push({
          id: `lms:${vevent.uid}:${inst.start.toISOString()}`,
          title,
          start: inst.start.toISOString(),
          end: inst.end ? inst.end.toISOString() : undefined,
          allDay: inst.isFullDay,
          location,
          url: vevent.url || undefined,
          source: "lms",
        });
      }
    }
    return out;
  }
}
