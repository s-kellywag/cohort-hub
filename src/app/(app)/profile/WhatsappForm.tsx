"use client";

import { startTransition, useActionState, useState } from "react";
import { updateMyWhatsapp, type ProfileState } from "./actions";
import type { WhatsappScope } from "@/lib/cohort-scope";

const initial: ProfileState = {};

export function WhatsappForm({
  current,
  scope,
  chosen,
  myCohortName,
  otherCohorts,
}: {
  current: string | null;
  scope: WhatsappScope;
  chosen: string[];
  myCohortName: string;
  otherCohorts: { id: string; name: string }[];
}) {
  const [state, action, pending] = useActionState(updateMyWhatsapp, initial);
  const [picked, setPicked] = useState<WhatsappScope>(scope);

  return (
    // Submit by hand instead of <form action>: React resets a form after its
    // action runs, which snapped the "Who can see it" choice back to the first
    // option even though the right one was saved.
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
      className="flex flex-col gap-3"
    >
      <label htmlFor="whatsapp" className="text-sm font-medium text-[#1E262C]">
        Your WhatsApp number
      </label>
      <input
        id="whatsapp"
        name="whatsapp"
        type="text"
        defaultValue={current ?? ""}
        placeholder="+1 555 0100"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <p className="text-xs text-[#9AA2A6]">
        Optional. Leave blank to keep it private. If you add it, classmates can
        reach you to coordinate (e.g. next to your trip stay).
      </p>

      <fieldset className="flex flex-col gap-1.5 text-sm text-[#1E262C]">
        <legend className="mb-1 text-sm font-medium">Who can see it</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="whatsapp_scope"
            value="own"
            checked={picked === "own"}
            onChange={() => setPicked("own")}
          />
          Only {myCohortName}
        </label>
        {otherCohorts.length ? (
          <>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="whatsapp_scope"
                value="all"
                checked={picked === "all"}
                onChange={() => setPicked("all")}
              />
              Every cohort in the program
            </label>
            <label className="flex items-center gap-2">
              <input
                type="radio"
                name="whatsapp_scope"
                value="chosen"
                checked={picked === "chosen"}
                onChange={() => setPicked("chosen")}
              />
              {myCohortName} plus the cohorts I choose
            </label>
            {picked === "chosen" ? (
              <div className="ml-6 flex flex-col gap-1">
                {otherCohorts.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 text-[13px]">
                    <input
                      type="checkbox"
                      name="whatsapp_cohort"
                      value={c.id}
                      defaultChecked={chosen.includes(c.id)}
                    />
                    {c.name}
                  </label>
                ))}
              </div>
            ) : null}
          </>
        ) : null}
      </fieldset>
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
