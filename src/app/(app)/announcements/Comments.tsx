"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addComment, editComment, deleteComment, type CommentState } from "./actions";

export type CommentVM = {
  id: string;
  authorName: string;
  body: string;
  createdAt: string;
  updatedAt: string | null;
  isMine: boolean;
};

const initial: CommentState = {};
const textareaCls =
  "rounded-lg border border-[#E4D7BE] bg-white px-3 py-2 text-sm text-[#1E262C] outline-none focus:border-[#B0792E]";

function AddForm({ announcementId }: { announcementId: string }) {
  const [state, action, pending] = useActionState(addComment, initial);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);

  return (
    <form ref={ref} action={action} className="mt-3 flex flex-col gap-2">
      <input type="hidden" name="announcement_id" value={announcementId} />
      <textarea name="body" required rows={2} placeholder="Add a comment…" className={textareaCls} />
      {state.message && !state.ok ? (
        <p className="text-xs text-[#C0392B]">{state.message}</p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Posting…" : "Comment"}
      </button>
    </form>
  );
}

function EditForm({ comment, onDone }: { comment: CommentVM; onDone: () => void }) {
  const [state, action, pending] = useActionState(editComment, initial);
  useEffect(() => {
    if (state.ok) onDone();
  }, [state, onDone]);

  return (
    <form action={action} className="mt-1 flex flex-col gap-2">
      <input type="hidden" name="id" value={comment.id} />
      <textarea name="body" defaultValue={comment.body} required rows={2} className={textareaCls} />
      {state.message && !state.ok ? (
        <p className="text-xs text-[#C0392B]">{state.message}</p>
      ) : null}
      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-[10px] bg-[#023069] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <button type="button" onClick={onDone} className="text-xs text-[#9AA2A6] hover:text-[#5A656B]">
          Cancel
        </button>
      </div>
    </form>
  );
}

export function Comments({
  announcementId,
  locked,
  isAdmin,
  comments,
}: {
  announcementId: string;
  locked: boolean;
  isAdmin: boolean;
  comments: CommentVM[];
}) {
  const [editingId, setEditingId] = useState<string | null>(null);

  return (
    <div className="mt-4 border-t border-[#F0E3CE] pt-3">
      <p className="mb-2 text-xs font-semibold text-[#B79A6A]">
        {comments.length} comment{comments.length === 1 ? "" : "s"}
        {locked ? " · 🔒 locked" : ""}
      </p>

      <ul className="flex flex-col gap-3">
        {comments.map((c) => (
          <li key={c.id} className="text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#0E151B]">{c.authorName}</span>
              <span className="text-[11px] text-[#9AA2A6]">
                {new Date(c.createdAt).toLocaleDateString()}
                {c.updatedAt ? " · edited" : ""}
              </span>
            </div>
            {editingId === c.id ? (
              <EditForm comment={c} onDone={() => setEditingId(null)} />
            ) : (
              <p className="whitespace-pre-wrap text-[#1E262C]">{c.body}</p>
            )}
            {(c.isMine || isAdmin) && editingId !== c.id ? (
              <div className="mt-1 flex items-center gap-3 text-[11px]">
                {c.isMine && !locked ? (
                  <button
                    type="button"
                    onClick={() => setEditingId(c.id)}
                    className="text-[#023069] hover:underline"
                  >
                    Edit
                  </button>
                ) : null}
                <form action={deleteComment}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="text-[#C0392B] hover:underline">Delete</button>
                </form>
              </div>
            ) : null}
          </li>
        ))}
        {comments.length === 0 ? (
          <li className="text-xs text-[#9AA2A6]">No comments yet.</li>
        ) : null}
      </ul>

      {locked ? (
        <p className="mt-3 text-xs text-[#9AA2A6]">🔒 Commenting is locked on this announcement.</p>
      ) : (
        <AddForm announcementId={announcementId} />
      )}
    </div>
  );
}
