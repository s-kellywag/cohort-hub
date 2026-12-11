"use client";

import { useState, useTransition } from "react";
import { createBox, type ActionState } from "./actions";

const inputCls =
  "min-w-0 flex-1 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";

export type SubjectOption = { id: string; name: string };

/** Free-text panel for suggesting a new expertise topic. */
function ExpertisePanel() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  function submit() {
    const value = name.trim();
    if (!value || pending) return;
    startTransition(async () => {
      const result = await createBox("expertise", value);
      setState(result);
      if (result.ok) {
        setName("");
        setOpen(false);
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setState({});
        }}
        className="rounded-lg border border-[#C7DBF3] bg-[#EAF2FC] px-3 py-2 text-sm font-semibold text-[#1E3A8A] hover:bg-[#DCEAFA]"
      >
        ＋ Suggest a new expertise
      </button>
    );
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-2 sm:w-auto">
      <div className="flex flex-wrap items-center gap-2">
        <input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") setOpen(false);
          }}
          maxLength={120}
          placeholder="e.g. Supply Chain & Logistics"
          aria-label="New expertise topic"
          className={inputCls}
        />
        <button
          type="button"
          onClick={submit}
          disabled={pending || !name.trim()}
          className="shrink-0 rounded-lg bg-[#023069] px-3 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setState({});
          }}
          className="shrink-0 text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
      {state.message ? (
        <span
          aria-live="polite"
          className={`text-xs ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </span>
      ) : null}
    </div>
  );
}

/** Subject-picker panel for starting a study squad tied to a course. */
function SquadPanel({ subjects, isAdmin }: { subjects: SubjectOption[]; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const [subjectId, setSubjectId] = useState("");
  const [state, setState] = useState<ActionState>({});
  const [pending, startTransition] = useTransition();

  function submit() {
    if (!subjectId || pending) return;
    startTransition(async () => {
      const result = await createBox("squad", subjectId);
      setState(result);
      if (result.ok) {
        setSubjectId("");
        setOpen(false);
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          setState({});
        }}
        className="rounded-lg border border-[#DDD0F5] bg-[#F1ECFB] px-3 py-2 text-sm font-semibold text-[#5B21B6] hover:bg-[#E7DEF8]"
      >
        ＋ Start a study squad
      </button>
    );
  }

  return (
    <div className="flex w-full max-w-md flex-col gap-2 sm:w-auto">
      <div className="flex flex-wrap items-center gap-2">
        {subjects.length ? (
          <select
            autoFocus
            value={subjectId}
            onChange={(e) => setSubjectId(e.target.value)}
            aria-label="Subject for the study squad"
            className={inputCls}
          >
            <option value="">Pick a subject…</option>
            {subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        ) : (
          <span className="text-xs text-[#9AA2A6]">
            Your cohort&apos;s subjects haven&apos;t been loaded yet.{" "}
            {isAdmin ? (
              <a href="/admin#subjects" className="font-semibold text-[#5B21B6] underline">
                Check Admin → Subjects
              </a>
            ) : (
              "Ask your cohort admin."
            )}
          </span>
        )}
        <button
          type="button"
          onClick={submit}
          disabled={pending || !subjectId}
          className="shrink-0 rounded-lg bg-[#5B21B6] px-3 py-2 text-sm font-semibold text-white hover:brightness-95 disabled:opacity-60"
        >
          {pending ? "Creating…" : "Create"}
        </button>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            setState({});
          }}
          className="shrink-0 text-xs text-[#9AA2A6] hover:text-[#5A656B]"
        >
          Cancel
        </button>
      </div>
      {state.message ? (
        <span
          aria-live="polite"
          className={`text-xs ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </span>
      ) : null}
    </div>
  );
}

export function CreateToolbar({ subjects, isAdmin = false }: { subjects: SubjectOption[]; isAdmin?: boolean }) {
  return (
    <div className="flex flex-wrap items-start gap-3">
      <ExpertisePanel />
      <SquadPanel subjects={subjects} isAdmin={isAdmin} />
    </div>
  );
}
