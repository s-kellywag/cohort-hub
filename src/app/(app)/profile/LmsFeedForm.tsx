"use client";

import { useActionState } from "react";
import { updateMyLmsUrl, type ProfileState } from "./actions";

const initial: ProfileState = {};

export function LmsFeedForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(updateMyLmsUrl, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="lms_ics_url" className="text-sm font-medium text-[#1E262C]">
        Your LMS calendar feed (ICS URL)
      </label>
      <input
        id="lms_ics_url"
        name="lms_ics_url"
        type="url"
        defaultValue={current ?? ""}
        placeholder="https://lms.example/feeds/calendars/…ics"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <p className="text-xs text-[#9AA2A6]">
        Our cohort&apos;s two groups have different calendars, so each person sets
        their own feed. In the LMS, find your calendar export / subscription
        (ICS) URL and paste it here — your dashboard and calendar then show your
        schedule. It&apos;s stored privately and only used to fetch your events.
      </p>
      {state.message ? (
        <p className={`text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}>
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save LMS feed"}
      </button>
    </form>
  );
}
