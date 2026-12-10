/**
 * Normalized calendar event shape used across the app, independent of source
 * (LMS ICS feed, social events table, trip weeks). Keeps the UI and the
 * ingest source decoupled — swapping the ICS library or adding a source means
 * producing CalEvent[], nothing else changes.
 */
export type CalEventSource = "lms" | "social" | "residential" | "governance" | "exchange";

export interface CalEvent {
  id: string;
  title: string;
  /** ISO 8601 start. */
  start: string;
  /** ISO 8601 end (optional). */
  end?: string;
  allDay: boolean;
  location?: string;
  url?: string;
  source: CalEventSource;
}

export interface CalendarSource {
  /** Return events overlapping [rangeStart, rangeEnd]. */
  fetchEvents(rangeStart: Date, rangeEnd: Date): Promise<CalEvent[]>;
}
