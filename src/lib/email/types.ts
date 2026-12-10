import "server-only";

/**
 * Thin email adapter. v1 magic-link delivery is handled by Supabase Auth itself;
 * this adapter covers app-sent transactional mail (e.g. future notifications)
 * and is the documented path to move magic-link delivery to Resend templates
 * without touching feature code.
 */
export interface EmailAttachment {
  /** File name shown to the recipient, e.g. "session.ics". */
  filename: string;
  /** Raw attachment content (UTF-8 text such as an iCalendar file). */
  content: string;
  /** MIME type, e.g. "text/calendar; method=REQUEST". */
  contentType?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}

export interface EmailAdapter {
  send(message: EmailMessage): Promise<{ ok: boolean; id?: string }>;
}
