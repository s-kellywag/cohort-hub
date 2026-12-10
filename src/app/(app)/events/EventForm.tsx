"use client";

import { useActionState, useState } from "react";
import { createEvent, updateEvent, type EventFormState } from "./actions";
import type { EventRow } from "@/lib/db/types";

const initial: EventFormState = {};

/** ISO → local "YYYY-MM-DDTHH:mm" for datetime-local prefill. Only ever runs
 *  client-side (the form mounts after the open toggle), so no hydration mismatch. */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Create a new social event, or edit one you posted (pass `event`). */
export function EventForm({ event }: { event?: EventRow }) {
  const isEdit = Boolean(event);
  const [state, action, pending] = useActionState(isEdit ? updateEvent : createEvent, initial);
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={
          isEdit
            ? "text-xs font-semibold text-[#5A656B] hover:text-[#0E151B]"
            : "rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
        }
      >
        {isEdit ? "Edit" : "+ New event"}
      </button>
    );
  }

  return (
    <form
      action={action}
      className="flex w-full flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-6"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display font-semibold text-[#0E151B]">{isEdit ? "Edit event" : "New social event"}</h2>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-sm text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>

      {isEdit ? <input type="hidden" name="id" value={event!.id} /> : null}

      <input
        name="title"
        required
        defaultValue={event?.title ?? ""}
        placeholder="Title (e.g. Cohort dinner downtown)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <textarea
        name="description"
        rows={2}
        defaultValue={event?.description ?? ""}
        placeholder="Details (optional)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[#5A656B]">
          Starts
          <input
            type="datetime-local"
            name="starts_at"
            required
            defaultValue={toLocalInput(event?.starts_at ?? null)}
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
        <label className="text-xs text-[#5A656B]">
          Ends (optional)
          <input
            type="datetime-local"
            name="ends_at"
            defaultValue={toLocalInput(event?.ends_at ?? null)}
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
      </div>
      <input
        name="location"
        defaultValue={event?.location ?? ""}
        placeholder="Location or meeting link"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <input
        name="whatsapp"
        defaultValue={event?.whatsapp ?? ""}
        placeholder="WhatsApp contact (optional) — incl. country code, e.g. +1 555 0100"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <label className="flex items-center gap-2 text-sm text-[#5A656B]">
        <input type="checkbox" name="is_virtual" defaultChecked={event?.is_virtual ?? false} /> Virtual event
      </label>

      {state.message ? (
        <p className={`text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}>{state.message}</p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Saving…" : isEdit ? "Save changes" : "Create event"}
      </button>
    </form>
  );
}
