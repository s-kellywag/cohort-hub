"use client";

import { useActionState, useMemo, useState } from "react";
import {
  disabledOptionIds,
  isRequired,
  layoutSurvey,
  MAX_TEXT_ANSWER,
  questionMap,
  toggleOption,
  validateAnswers,
  visibleQuestionIds,
  type Answers,
  type SurveyQuestion,
} from "@/lib/surveys";
import { submitSurvey, type SurveySubmitState } from "./actions";

const initial: SurveySubmitState = {};
const inputCls =
  "w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";

export function SurveyForm({
  surveyId,
  questions,
  initialAnswers,
  responded,
  preview,
}: {
  surveyId: string;
  questions: SurveyQuestion[];
  initialAnswers: Answers;
  responded: boolean;
  /** Draft preview for admins: the form works, but nothing can be saved. */
  preview: boolean;
}) {
  const [state, formAction, pending] = useActionState(submitSurvey, initial);
  const [answers, setAnswers] = useState<Answers>(initialAnswers);
  const [localErrors, setLocalErrors] = useState<Record<string, string>>({});

  const byId = useMemo(() => questionMap(questions), [questions]);
  const blocks = useMemo(() => layoutSurvey(questions), [questions]);
  const visible = visibleQuestionIds(questions, answers);
  const errors = { ...(state.errors ?? {}), ...localErrors };

  function clearError(qid: string) {
    if (!localErrors[qid]) return;
    setLocalErrors((prev) => {
      const next = { ...prev };
      delete next[qid];
      return next;
    });
  }

  function setSelection(q: SurveyQuestion, optionId: string, checked: boolean) {
    const current = answers[q.id]?.optionIds ?? [];
    const next = toggleOption(q, current, optionId, checked);
    setAnswers({ ...answers, [q.id]: { optionIds: next, text: null } });
    clearError(q.id);
  }

  function setText(q: SurveyQuestion, text: string) {
    setAnswers({ ...answers, [q.id]: { optionIds: [], text } });
    clearError(q.id);
  }

  function renderQuestion(q: SurveyQuestion, label: string | null) {
    if (!visible.has(q.id)) return null;
    if (q.kind === "text") {
      return (
        <div key={q.id} className="whitespace-pre-line rounded-xl bg-[#F4F7F8] p-4 text-sm leading-relaxed text-[#1E2F3A]">
          {q.prompt}
          {q.help ? <p className="mt-2 text-xs text-[#5A656B]">{q.help}</p> : null}
        </div>
      );
    }
    const required = isRequired(q, answers, byId);
    const err = errors[q.id];
    const selected = answers[q.id]?.optionIds ?? [];
    const disabled = disabledOptionIds(q, selected);
    const legendId = `q-${q.id}`;
    return (
      <fieldset
        key={q.id}
        aria-labelledby={legendId}
        aria-invalid={err ? true : undefined}
        className={`rounded-xl border p-4 ${err ? "border-[#E9C9C4] bg-[#FDF6F5]" : "border-[#EEF1F2]"}`}
      >
        <p id={legendId} className="whitespace-pre-line text-sm font-semibold text-[#0E151B]">
          {label ? <span className="mr-1.5 text-[#023069]">{label}.</span> : null}
          {q.prompt}
          {required ? <span className="ml-1 text-[#C0392B]" aria-label="required">*</span> : null}
        </p>
        {q.help ? <p className="mt-1 whitespace-pre-line text-xs text-[#5A656B]">{q.help}</p> : null}

        <div className="mt-3 flex flex-col gap-2">
          {q.kind === "open_text" ? (
            <textarea
              rows={3}
              maxLength={MAX_TEXT_ANSWER}
              value={answers[q.id]?.text ?? ""}
              onChange={(e) => setText(q, e.target.value)}
              aria-labelledby={legendId}
              className={`${inputCls} resize-y`}
            />
          ) : (
            q.options.map((o) => {
              const isDisabled = disabled.has(o.id);
              return (
                <label
                  key={o.id}
                  className={`flex items-start gap-2 text-sm ${isDisabled ? "text-[#9AA2A6]" : "text-[#1E262C]"}`}
                >
                  <input
                    type={q.kind === "single_select" ? "radio" : "checkbox"}
                    name={`q-${q.id}`}
                    className="mt-0.5 accent-[#023069]"
                    checked={selected.includes(o.id)}
                    disabled={isDisabled}
                    onChange={(e) => setSelection(q, o.id, e.target.checked)}
                  />
                  <span>{o.label}</span>
                </label>
              );
            })
          )}
        </div>
        {err ? (
          <p className="mt-2 text-xs font-medium text-[#C0392B]" role="alert">
            {err}
          </p>
        ) : null}
      </fieldset>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        // Instant feedback with the same rules the server applies.
        const r = validateAnswers(questions, answers);
        if (!r.ok) {
          e.preventDefault();
          setLocalErrors(r.errors);
        } else {
          setLocalErrors({});
        }
      }}
      className="flex flex-col gap-4"
    >
      <input type="hidden" name="survey_id" value={surveyId} />
      <input type="hidden" name="answers" value={JSON.stringify(answers)} />

      {blocks.map((b) => {
        if (b.type === "context") return renderQuestion(b.question, null);
        if (b.type === "question") return renderQuestion(b.question, b.number);
        const shown = b.items.filter((i) => visible.has(i.question.id));
        if (shown.length === 0) return null;
        return (
          <section key={`g-${b.number}`} className="flex flex-col gap-3 rounded-2xl border border-[#E5E9EB] p-4">
            <h3 className="font-display text-[15px] font-semibold text-[#0E151B]">
              <span className="mr-1.5 text-[#023069]">{b.number}.</span>
              {b.label}
            </h3>
            {shown.map((i) => renderQuestion(i.question, i.label))}
          </section>
        );
      })}

      {Object.keys(localErrors).length > 0 ? (
        <p className="text-sm text-[#C0392B]" aria-live="polite">
          Some answers need attention — see the highlighted questions.
        </p>
      ) : state.message ? (
        <p aria-live="polite" className={`text-sm font-medium ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}>
          {state.message}
        </p>
      ) : null}

      {preview ? (
        <p className="rounded-lg bg-[#FFF9EC] px-3 py-2 text-sm text-[#7A5B12]">
          Draft preview — answers can&apos;t be saved until the survey is opened.
        </p>
      ) : (
        <button
          type="submit"
          disabled={pending}
          className="self-start rounded-[10px] bg-[#023069] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          {pending ? "Saving…" : responded || state.ok ? "Update my answers" : "Submit my answers"}
        </button>
      )}
    </form>
  );
}
