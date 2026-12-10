"use client";

import { useState } from "react";
import { resetCalendarToken } from "./actions";

export function CalendarSubscribe({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard may be unavailable; the input is selectable as a fallback.
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-[#5A656B]">
        Subscribe to the cohort&apos;s social &amp; trip events in Outlook,
        Apple Calendar, or Google Calendar using this private link:
      </p>
      <div className="flex gap-2">
        <input
          readOnly
          value={url}
          onFocus={(e) => e.currentTarget.select()}
          className="flex-1 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-xs text-[#0E151B] outline-none"
        />
        <button
          type="button"
          onClick={copy}
          className="rounded-[10px] bg-[#023069] px-3 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <details className="text-xs text-[#5A656B]">
        <summary className="cursor-pointer">How to subscribe</summary>
        <ul className="mt-2 list-disc space-y-1 pl-5">
          <li><strong>Apple Calendar:</strong> File → New Calendar Subscription → paste the link.</li>
          <li><strong>Outlook:</strong> Add calendar → Subscribe from web → paste the link.</li>
          <li><strong>Google Calendar:</strong> Other calendars → From URL → paste the link.</li>
        </ul>
      </details>
      <p className="text-xs text-[#9AA2A6]">
        This link is private to you. If you ever share it by accident, reset it
        below — your old link stops working immediately.
      </p>
      <form action={resetCalendarToken}>
        <button
          type="submit"
          className="rounded-[10px] border border-[#D6DBDE] bg-white px-3 py-1.5 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
        >
          Reset my calendar link
        </button>
      </form>
    </div>
  );
}
