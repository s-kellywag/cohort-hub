"use client";

import { useActionState } from "react";
import { createSwitchRequest, type SwitchState } from "./actions";

const initial: SwitchState = {};

/** "Request switch" button for one class day, with inline result feedback. */
export function SwitchRequestForm({ classDayId }: { classDayId: string }) {
  const [state, action, pending] = useActionState(createSwitchRequest, initial);

  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="class_day_id" value={classDayId} />
      <button
        type="submit"
        disabled={pending}
        className="rounded-lg bg-[#023069] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Requesting…" : "Request switch"}
      </button>
      {state.message ? (
        <span
          aria-live="polite"
          className={`text-[11px] ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
