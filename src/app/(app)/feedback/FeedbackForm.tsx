"use client";

import { useActionState, useRef } from "react";
import { submitFeedback, type FeedbackState } from "./actions";

const initial: FeedbackState = {};

export function FeedbackForm() {
  const [state, action, pending] = useActionState(submitFeedback, initial);
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form
      ref={formRef}
      action={async (fd) => {
        await action(fd);
        formRef.current?.reset();
      }}
      className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-6"
    >
      <label htmlFor="body" className="text-sm font-semibold text-[#1E262C]">
        What&apos;s on your mind?
      </label>
      <textarea
        id="body"
        name="body"
        rows={4}
        required
        placeholder="A bug, an idea, something confusing…"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <label className="text-sm text-[#5A656B]">
        Screenshot (optional)
        <input
          type="file"
          name="screenshot"
          accept="image/*"
          className="mt-1 block w-full text-sm text-[#5A656B] file:mr-3 file:rounded-md file:border-0 file:bg-[#E7EDF1] file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-[#023069]"
        />
      </label>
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
        {pending ? "Sending…" : "Send feedback"}
      </button>
    </form>
  );
}
