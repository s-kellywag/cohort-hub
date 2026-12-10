"use client";

import { useActionState } from "react";
import { updateMyWhatsapp, type ProfileState } from "./actions";

const initial: ProfileState = {};

export function WhatsappForm({ current }: { current: string | null }) {
  const [state, action, pending] = useActionState(updateMyWhatsapp, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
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
        Optional. If you add it, it&apos;s visible to signed-in classmates (e.g.
        next to your trip stay) so they can reach you to coordinate. Leave
        blank to keep it private.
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
