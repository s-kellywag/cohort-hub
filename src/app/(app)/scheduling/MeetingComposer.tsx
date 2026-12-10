"use client";

import { useState } from "react";

/** Local YYYY-MM-DD for today, for the date input default. */
function todayLocal(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Combine a date + "HH:MM" (local) into an absolute ISO instant, or null if invalid. */
function toIso(date: string, time: string): string | null {
  if (!date || !time) return null;
  const ms = new Date(`${date}T${time}`).getTime();
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}

export function MeetingComposer({
  groupId,
  groupName,
  whatsappUrl,
}: {
  groupId: string;
  groupName: string;
  whatsappUrl: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(`${groupName} meeting`);
  const [date, setDate] = useState(todayLocal());
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("10:00");
  const [location, setLocation] = useState("");

  const startIso = toIso(date, start);
  const endIso = toIso(date, end);
  const valid =
    title.trim().length > 0 &&
    startIso !== null &&
    endIso !== null &&
    Date.parse(endIso) > Date.parse(startIso);

  const downloadUrl = valid
    ? `/scheduling/ics?group=${encodeURIComponent(groupId)}` +
      `&title=${encodeURIComponent(title.trim())}` +
      `&start=${encodeURIComponent(startIso!)}` +
      `&end=${encodeURIComponent(endIso!)}` +
      (location.trim() ? `&location=${encodeURIComponent(location.trim())}` : "")
    : "#";

  const inputCls =
    "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-lg border border-[#D6DBDE] px-3 py-2 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
      >
        ＋ Plan a meeting
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-[#EEF1F2] bg-[#FAFAFB] p-4">
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-medium text-[#1E262C]">Plan a meeting</p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Close
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-xs text-[#5A656B] sm:col-span-2">
          Title
          <input value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[#5A656B]">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[#5A656B]">
          Location / link <span className="text-[#9AA2A6]">(optional)</span>
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="Zoom link or place"
            className={inputCls}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[#5A656B]">
          Start
          <input type="time" value={start} onChange={(e) => setStart(e.target.value)} className={inputCls} />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[#5A656B]">
          End
          <input type="time" value={end} onChange={(e) => setEnd(e.target.value)} className={inputCls} />
        </label>
      </div>

      <p className="mt-3 text-xs text-[#9AA2A6]">
        Times are in your local timezone. The downloaded invite includes every group
        member as an attendee and is <strong>not</strong> added to the cohort calendar.
      </p>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a
          href={downloadUrl}
          download
          aria-disabled={!valid}
          className={`rounded-[10px] px-4 py-2 text-sm font-semibold text-white ${
            valid ? "bg-[#023069] hover:bg-[#02214A]" : "pointer-events-none bg-[#9AA2A6]"
          }`}
        >
          ⬇ Download invite (.ics)
        </a>
        {whatsappUrl ? (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[10px] border border-[#D6DBDE] px-4 py-2 text-sm font-semibold text-[#023069] hover:bg-[#E7EDF1]"
          >
            Share via WhatsApp ↗
          </a>
        ) : null}
      </div>
      {whatsappUrl ? (
        <p className="mt-2 text-xs text-[#9AA2A6]">
          Tip: download the .ics, then attach it in the group chat so teammates can add it too.
        </p>
      ) : null}
    </div>
  );
}
