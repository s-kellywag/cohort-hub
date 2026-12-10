"use client";

import { useActionState, useState } from "react";
import { createResidentialEvent, type REventState } from "./actions";

const initial: REventState = {};

export function ResidentialEventForm({ residentialId }: { residentialId: string }) {
  const [state, action, pending] = useActionState(createResidentialEvent, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
      >
        + Propose a gathering
      </button>
    );
  }

  return (
    <form
      action={action}
      className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-5"
    >
      <input type="hidden" name="residential_id" value={residentialId} />
      <div className="flex items-center justify-between">
        <h3 className="font-display font-semibold text-[#0E151B]">New gathering</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-[#9AA2A6] hover:text-[#0E151B]"
        >
          Cancel
        </button>
      </div>
      <input
        name="title"
        required
        placeholder="Title (e.g. Group dinner, study session, day trip)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <textarea
        name="description"
        rows={2}
        placeholder="Details (optional)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <input
        name="whatsapp"
        placeholder="WhatsApp for questions (optional) — incl. country code"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs text-[#5A656B] sm:col-span-1">
          When
          <input
            type="datetime-local"
            name="starts_at"
            required
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
        <label className="text-xs text-[#5A656B] sm:col-span-1">
          Headcount cap (optional)
          <input
            type="number"
            name="headcount_cap"
            min={1}
            placeholder="e.g. 8"
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
        <label className="text-xs text-[#5A656B] sm:col-span-1">
          Place
          <input
            name="place"
            placeholder="Where"
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
      </div>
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
        {pending ? "Posting…" : "Post gathering"}
      </button>
    </form>
  );
}
