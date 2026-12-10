"use client";

import { useActionState } from "react";
import { postStay, type StayState } from "./actions";
import type { StayRow } from "@/lib/db/types";

const initial: StayState = {};

export function StayForm({
  residentialId,
  existing,
}: {
  residentialId: string;
  existing: StayRow | null;
}) {
  const [state, action, pending] = useActionState(postStay, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="residential_id" value={residentialId} />
      <input
        name="place"
        required
        defaultValue={existing?.place ?? ""}
        placeholder="Hotel or area (e.g. Hotel North / town center)"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[#5A656B]">
          Check-in
          <input
            type="date"
            name="check_in"
            defaultValue={existing?.check_in ?? ""}
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
        <label className="text-xs text-[#5A656B]">
          Check-out
          <input
            type="date"
            name="check_out"
            defaultValue={existing?.check_out ?? ""}
            className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
      </div>
      <label className="flex items-center gap-2 text-sm text-[#5A656B]">
        <input
          type="checkbox"
          name="open_to_share"
          defaultChecked={existing?.open_to_share ?? false}
        />
        Open to sharing / splitting a place / want a roommate
      </label>
      <textarea
        name="notes"
        rows={2}
        defaultValue={existing?.notes ?? ""}
        placeholder="Notes (optional) — e.g. 'twin room spare', 'arriving Sun night'"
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
        {pending ? "Saving…" : existing ? "Update my stay" : "Post my stay"}
      </button>
    </form>
  );
}
