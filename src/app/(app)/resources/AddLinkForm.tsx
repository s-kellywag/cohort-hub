"use client";

import { useActionState, useEffect, useRef } from "react";
import { addResourceLink, type ResourceState } from "./actions";
import { RESOURCE_KINDS, resourceKindMeta } from "@/lib/resources";
import { RESOURCE_COURSES } from "./courses";

const initial: ResourceState = {};

export function AddLinkForm() {
  const [state, action, pending] = useActionState(addResourceLink, initial);
  const formRef = useRef<HTMLFormElement>(null);

  // Clear the fields only after a successful add (keep input on error).
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);

  const isError = state.message != null && !state.ok;

  return (
    <form
      ref={formRef}
      action={action}
      className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] bg-white p-6"
    >
      <h2 className="font-display font-semibold text-[#0E151B]">Add a link</h2>
      <p className="text-xs text-[#9AA2A6]">
        Share a Google Drive folder, doc, or any web link — no file upload.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <input
          name="title"
          required
          placeholder="Title (e.g. P&M shared Drive)"
          className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
        />
        <label className="text-xs text-[#9AA2A6]">
          Subject
          <select
            name="course"
            defaultValue="General"
            className="mt-1 block w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          >
            {RESOURCE_COURSES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[#9AA2A6]">
          Kind
          <select
            name="kind"
            defaultValue="other"
            className="mt-1 block w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          >
            {RESOURCE_KINDS.map((k) => {
              const { label, icon } = resourceKindMeta(k);
              return (
                <option key={k} value={k}>
                  {icon} {label}
                </option>
              );
            })}
          </select>
        </label>
      </div>
      <input
        name="url"
        type="url"
        required
        placeholder="https://drive.google.com/…"
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <p
        role={isError ? "alert" : "status"}
        aria-live={isError ? "assertive" : "polite"}
        className={`min-h-[1.25rem] text-sm ${isError ? "text-[#C0392B]" : "text-[#023069]"}`}
      >
        {state.message ? `${isError ? "⚠️ " : ""}${state.message}` : ""}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Adding…" : "Add link"}
      </button>
      <p className="text-xs text-[#9AA2A6]">
        Shared with the whole cohort. You can delete anything you add.
      </p>
    </form>
  );
}
