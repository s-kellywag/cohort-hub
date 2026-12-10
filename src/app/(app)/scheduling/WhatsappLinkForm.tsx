"use client";

import { useActionState } from "react";
import { updateGroupWhatsapp, type GroupWhatsappState } from "./actions";

const initial: GroupWhatsappState = {};

export function WhatsappLinkForm({
  groupId,
  current,
}: {
  groupId: string;
  current: string | null;
}) {
  const [state, action, pending] = useActionState(updateGroupWhatsapp, initial);

  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="group_id" value={groupId} />
      <input
        name="whatsapp_url"
        type="url"
        defaultValue={current ?? ""}
        placeholder="https://chat.whatsapp.com/…"
        aria-label="Group WhatsApp invite link"
        className="min-w-0 flex-1 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <button
        type="submit"
        disabled={pending}
        className="shrink-0 rounded-lg border border-[#D6DBDE] px-3 py-2 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save link"}
      </button>
      {state.message ? (
        <span
          aria-live="polite"
          className={`w-full text-xs ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </span>
      ) : null}
    </form>
  );
}
