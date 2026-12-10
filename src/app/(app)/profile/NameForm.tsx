"use client";

import { useActionState } from "react";
import { updateMyName, type ProfileState } from "./actions";

const initial: ProfileState = {};

export function NameForm({ currentName }: { currentName: string | null }) {
  const [state, action, pending] = useActionState(updateMyName, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <label htmlFor="name" className="text-sm font-medium text-[#1E262C]">
        Display name
      </label>
      <input
        id="name"
        name="name"
        defaultValue={currentName ?? ""}
        required
        placeholder="e.g. Avery Example"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <p className="text-xs text-[#9AA2A6]">
        Shown to classmates on trip coordination and event RSVPs so they
        can find and reach you.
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
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
