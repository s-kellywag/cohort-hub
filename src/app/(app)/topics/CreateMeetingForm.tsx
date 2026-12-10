"use client";

import { useActionState, useState } from "react";
import { createMeeting, type FormState } from "./actions";

const initial: FormState = {};

/** Admin-only: create a new admin meeting. */
export function CreateMeetingForm() {
  const [state, action, pending] = useActionState(createMeeting, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-[10px] border border-[#D6DBDE] bg-white px-3 py-1.5 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
      >
        + New meeting
      </button>
    );
  }

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <label className="text-xs text-[#5A656B]">
        Meeting name
        <input
          name="title"
          required
          placeholder="e.g. March reps↔admin meeting"
          className="mt-1 block w-56 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-1.5 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
        />
      </label>
      <label className="text-xs text-[#5A656B]">
        Date
        <input
          name="meeting_date"
          type="date"
          className="mt-1 block rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-1.5 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
        />
      </label>
      <button
        type="submit"
        disabled={pending}
        className="rounded-[10px] bg-[#023069] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Creating…" : "Create"}
      </button>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="text-xs text-[#9AA2A6] hover:text-[#5A656B]"
      >
        Cancel
      </button>
      {state.message ? (
        <p className={`w-full text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}>
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
