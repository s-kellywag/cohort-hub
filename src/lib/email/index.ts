import "server-only";

import { Resend } from "resend";
import { serverEnv } from "@/lib/env";
import type { EmailAdapter, EmailMessage } from "./types";

/** Resend-backed transport. Used when EMAIL_PROVIDER=resend. */
class ResendEmailAdapter implements EmailAdapter {
  async send(message: EmailMessage): Promise<{ ok: boolean; id?: string }> {
    const resend = new Resend(serverEnv.resendApiKey);
    const { data, error } = await resend.emails.send({
      from: serverEnv.emailFrom,
      to: message.to,
      subject: message.subject,
      html: message.html,
      ...(message.text ? { text: message.text } : {}),
      ...(message.attachments?.length
        ? {
            attachments: message.attachments.map((a) => ({
              filename: a.filename,
              content: Buffer.from(a.content, "utf-8"),
              ...(a.contentType ? { contentType: a.contentType } : {}),
            })),
          }
        : {}),
    });
    if (error) {
      console.error("[email] Resend error:", error);
      return { ok: false };
    }
    return { ok: true, id: data?.id };
  }
}

/** No-network transport that logs to the server console — default before Resend is set up. */
class ConsoleEmailAdapter implements EmailAdapter {
  async send(message: EmailMessage): Promise<{ ok: boolean; id?: string }> {
    const attachNote = message.attachments?.length
      ? `\n[attachments: ${message.attachments.map((a) => a.filename).join(", ")}]`
      : "";
    console.info(
      `[email:console] To: ${message.to}\nSubject: ${message.subject}\n${message.text ?? message.html}${attachNote}`,
    );
    return { ok: true };
  }
}

export const email: EmailAdapter =
  serverEnv.emailProvider === "resend"
    ? new ResendEmailAdapter()
    : new ConsoleEmailAdapter();

export type { EmailAdapter, EmailMessage, EmailAttachment } from "./types";
