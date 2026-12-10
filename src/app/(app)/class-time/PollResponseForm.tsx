"use client";

import { useActionState, useState } from "react";
import { submitResponse, type PollState } from "./actions";

const initial: PollState = {};
const inputCls =
  "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";

export function PollResponseForm({
  pollId,
  hasTimezone,
  existing,
}: {
  pollId: string;
  hasTimezone: boolean;
  existing: {
    currentOk: boolean;
    availStart: string | null;
    availEnd: string | null;
    comment: string | null;
  } | null;
}) {
  const [state, action, pending] = useActionState(submitResponse, initial);
  const [choice, setChoice] = useState<"current" | "suggest">(
    existing && !existing.currentOk ? "suggest" : "current",
  );

  return (
    <form action={action} className="mt-3 flex flex-col gap-3">
      <input type="hidden" name="poll_id" value={pollId} />

      <label className="flex items-center gap-2 text-sm text-[#1E262C]">
        <input
          type="radio"
          name="choice"
          value="current"
          checked={choice === "current"}
          onChange={() => setChoice("current")}
        />
        👍 The current time works for me
      </label>

      <label className="flex items-center gap-2 text-sm text-[#1E262C]">
        <input
          type="radio"
          name="choice"
          value="suggest"
          checked={choice === "suggest"}
          onChange={() => setChoice("suggest")}
        />
        I&apos;d prefer a different time — here&apos;s when I&apos;m available
      </label>

      {choice === "suggest" ? (
        !hasTimezone ? (
          <p className="text-xs text-[#C0392B]">
            Set your timezone on your profile first so we can place your window correctly.
          </p>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pl-6 text-sm text-[#5A656B]">
            I can attend a 2-hour class any time between
            <input
              name="avail_start"
              type="time"
              defaultValue={existing?.availStart ?? "08:00"}
              className={inputCls}
            />
            and
            <input
              name="avail_end"
              type="time"
              defaultValue={existing?.availEnd ?? "14:00"}
              className={inputCls}
            />
            <span className="text-xs text-[#9AA2A6]">(your local time)</span>
          </div>
        )
      ) : null}

      <label className="flex flex-col gap-1 text-sm text-[#5A656B]">
        Comment <span className="text-xs text-[#9AA2A6]">(optional, max 300 characters)</span>
        <textarea
          name="comment"
          rows={2}
          maxLength={300}
          defaultValue={existing?.comment ?? ""}
          placeholder="Anything you'd like the reps to know…"
          className={`${inputCls} resize-y`}
        />
      </label>

      {state.message ? (
        <p
          aria-live="polite"
          className={`text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Saving…" : existing ? "Update my response" : "Submit"}
      </button>
    </form>
  );
}
