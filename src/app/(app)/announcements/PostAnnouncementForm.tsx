"use client";

import { useActionState, useState } from "react";
import { AudienceSelect } from "@/components/AudienceSelect";
import { postAnnouncement, type AnnouncementState } from "./actions";

const initial: AnnouncementState = {};

export function PostAnnouncementForm() {
  const [state, action, pending] = useActionState(postAnnouncement, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
      >
        + New announcement
      </button>
    );
  }

  return (
    <form
      action={action}
      className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display font-semibold text-[#0E151B]">New announcement</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-[#9AA2A6] hover:text-[#1E262C]"
        >
          Cancel
        </button>
      </div>
      <input
        name="title"
        required
        placeholder="Title (e.g. Reps meet admin Thursday)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <textarea
        name="body"
        rows={4}
        required
        placeholder="Announcement text…"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <AudienceSelect />
      <label className="flex items-center gap-2 text-sm text-[#5A656B]">
        <input type="checkbox" name="notify" defaultChecked /> Notify everyone who can see it
        in-app
      </label>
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
        {pending ? "Posting…" : "Post announcement"}
      </button>
    </form>
  );
}
