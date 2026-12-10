"use client";

import { useActionState, useState } from "react";
import { nominateTopic, type FormState } from "./actions";

const initial: FormState = {};

export function NominateForm() {
  const [state, action, pending] = useActionState(nominateTopic, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
      >
        + Nominate a topic
      </button>
    );
  }

  return (
    <form
      action={action}
      className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display font-semibold text-[#0E151B]">Nominate a topic</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
      <p className="rounded-lg bg-[#E7EDF1] px-3 py-2 text-xs text-[#5A656B]">
        🔒 Nominations are <strong>pseudonymous</strong> — your classmates can&apos;t
        see who raised a topic. Only the class reps can, and only for moderation.
      </p>
      <input
        name="title"
        required
        placeholder="Topic title (e.g. More vegetarian options at trip lunches)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <textarea
        name="description"
        rows={3}
        placeholder="What should the reps raise, and why? (optional)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <input
        name="category"
        placeholder="Category (optional, e.g. Academics, Facilities, Social)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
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
        {pending ? "Submitting…" : "Submit nomination"}
      </button>
    </form>
  );
}
