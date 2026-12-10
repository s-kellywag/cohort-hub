"use client";

import { useActionState } from "react";
import { addComment, type FormState } from "./actions";

const initial: FormState = {};

export function AddCommentForm({ topicId }: { topicId: string }) {
  const [state, action, pending] = useActionState(addComment, initial);

  return (
    <form action={action} className="flex flex-col gap-2">
      <input type="hidden" name="topicId" value={topicId} />
      <textarea
        name="body"
        rows={3}
        required
        placeholder="Add a comment (pseudonymous to classmates)…"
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
        {pending ? "Posting…" : "Comment"}
      </button>
    </form>
  );
}
