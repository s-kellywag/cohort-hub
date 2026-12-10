import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { loadQuestions, loadSurvey, surveysVisibleToMembers, viewerZone } from "@/lib/surveys-server";
import {
  formatClosing,
  isSelectKind,
  isoToZonedWallClock,
  openProblems,
  QUESTION_KINDS,
  questionLabels,
  sortQuestions,
  surveyPhase,
  type SurveyQuestion,
} from "@/lib/surveys";
import {
  addOption,
  addQuestion,
  closeSurvey,
  deleteOption,
  deleteQuestion,
  deleteSurvey,
  moveOption,
  moveQuestion,
  notifySurveyNow,
  openSurvey,
  updateOption,
  updateQuestion,
  updateSurveyMeta,
} from "../actions";
import { Flash, PhaseBadge, dangerBtn, inputCls, one, primaryBtn, smallBtn, smallInputCls } from "../ui";

export const metadata = { title: "Edit survey · Admin" };

export default async function AdminSurveyPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const admin = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const survey = await loadSurvey(supabase, id);
  if (!survey) notFound();

  const [questions, { count: responseCount }, pageVisible] = await Promise.all([
    loadQuestions(supabase, id),
    supabase.from("survey_responses").select("member_id", { count: "exact", head: true }).eq("survey_id", id),
    surveysVisibleToMembers(),
  ]);
  const ordered = sortQuestions(questions);
  const labels = questionLabels(ordered);
  const locked = (responseCount ?? 0) > 0;
  const zone = viewerZone(admin);
  const nowMs = new Date().getTime();
  const phase = surveyPhase(survey, nowMs);
  const problems = phase === "draft" ? openProblems(ordered, survey.closes_at, nowMs) : [];

  const nameOf = (q: SurveyQuestion) => (labels.get(q.id) ? `Q${labels.get(q.id)}` : "Context");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href="/admin/surveys" className="text-sm font-semibold text-[#023069] hover:underline">
          ← All surveys
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B]">{survey.title}</h1>
          <PhaseBadge phase={phase} />
        </div>
        <div className="mt-1 flex flex-wrap gap-4 text-sm font-semibold">
          <Link href={`/surveys/${id}`} className="text-[#023069] hover:underline">
            {phase === "draft" ? "Preview as a member" : "Member view"} →
          </Link>
          {phase !== "draft" ? (
            <Link href={`/admin/surveys/${id}/results`} className="text-[#023069] hover:underline">
              Results ({responseCount ?? 0}) →
            </Link>
          ) : null}
        </div>
      </div>

      <Flash error={one(sp.error)} saved={one(sp.saved)} />

      {locked ? (
        <p className="rounded-xl border border-[#F0E3C4] bg-[#FFF9EC] px-4 py-3 text-sm text-[#7A5B12]">
          🔒 This survey has {responseCount} response{responseCount === 1 ? "" : "s"}, so its structure is locked: you can
          fix wording (titles, help text, group labels, option labels) but not add, remove, reorder or change
          questions, options or rules.
        </p>
      ) : null}

      {/* Lifecycle */}
      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="font-display font-semibold text-[#0E151B]">Status</h2>
        {phase === "draft" ? (
          <>
            <p className="mt-1 text-sm text-[#5A656B]">Draft — only admins can see it.</p>
            {problems.length ? (
              <ul className="mt-2 list-disc pl-5 text-sm text-[#7A5B12]">
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
            {!pageVisible ? (
              <p className="mt-2 text-xs text-[#9AA2A6]">
                The Surveys page is hidden from members, so opening now won&apos;t notify anyone. You can send the
                notification later.
              </p>
            ) : null}
            <form action={openSurvey} className="mt-3">
              <input type="hidden" name="id" value={id} />
              <button type="submit" className={primaryBtn} disabled={problems.length > 0}>
                Open survey
              </button>
            </form>
          </>
        ) : null}
        {phase === "open" ? (
          <>
            <p className="mt-1 text-sm text-[#5A656B]">
              Open — closes {survey.closes_at ? formatClosing(survey.closes_at, zone) : "—"}.{" "}
              {survey.notified_at ? "Members were notified." : "Members have not been notified yet."}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              {!survey.notified_at ? (
                <form action={notifySurveyNow}>
                  <input type="hidden" name="id" value={id} />
                  <button type="submit" className={smallBtn} disabled={!pageVisible}>
                    Notify members now
                  </button>
                </form>
              ) : null}
              <form action={closeSurvey}>
                <input type="hidden" name="id" value={id} />
                <button type="submit" className={dangerBtn}>
                  Close now
                </button>
              </form>
            </div>
          </>
        ) : null}
        {phase === "closed" ? (
          <p className="mt-1 text-sm text-[#5A656B]">
            Closed {survey.closes_at ? formatClosing(survey.closes_at, zone) : ""} with {responseCount ?? 0} response
            {responseCount === 1 ? "" : "s"}. To reopen, move the closing date later below.
          </p>
        ) : null}
      </section>

      {/* Details */}
      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="font-display font-semibold text-[#0E151B]">Details</h2>
        <form action={updateSurveyMeta} className="mt-3 flex flex-col gap-3">
          <input type="hidden" name="id" value={id} />
          <label className="text-sm text-[#5A656B]">
            Title
            <input name="title" required maxLength={200} defaultValue={survey.title} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-sm text-[#5A656B]">
            Intro <span className="text-xs text-[#9AA2A6]">(optional)</span>
            <textarea name="intro" rows={3} maxLength={4000} defaultValue={survey.intro ?? ""} className={`mt-1 resize-y ${inputCls}`} />
          </label>
          <label className="text-sm text-[#5A656B]">
            Closes <span className="text-xs text-[#9AA2A6]">(your time zone: {zone.replace(/_/g, " ")})</span>
            <input
              name="closes_local"
              type="datetime-local"
              defaultValue={survey.closes_at ? isoToZonedWallClock(survey.closes_at, zone) : ""}
              className={`mt-1 ${inputCls}`}
            />
          </label>
          <button type="submit" className={`self-start ${primaryBtn}`}>
            Save details
          </button>
        </form>
      </section>

      {/* Questions */}
      <section className="flex flex-col gap-4">
        <h2 className="font-display text-lg font-semibold text-[#0E151B]">Questions</h2>
        {ordered.length === 0 ? (
          <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">No questions yet.</p>
        ) : null}
        {ordered.map((q, idx) => {
          const earlierSelects = ordered.slice(0, idx).filter((x) => isSelectKind(x.kind));
          return (
            <div key={q.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-[#023069]">
                  {nameOf(q)}
                  <span className="ml-2 font-normal text-[#9AA2A6]">
                    {QUESTION_KINDS.find((k) => k.value === q.kind)?.label}
                    {q.group_label ? ` · group “${q.group_label}”` : ""}
                  </span>
                </p>
                {!locked ? (
                  <div className="flex gap-1.5">
                    <form action={moveQuestion}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="survey_id" value={id} />
                      <input type="hidden" name="dir" value="up" />
                      <button type="submit" className={smallBtn} disabled={idx === 0} aria-label="Move up">
                        ↑
                      </button>
                    </form>
                    <form action={moveQuestion}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="survey_id" value={id} />
                      <input type="hidden" name="dir" value="down" />
                      <button type="submit" className={smallBtn} disabled={idx === ordered.length - 1} aria-label="Move down">
                        ↓
                      </button>
                    </form>
                    <form action={deleteQuestion}>
                      <input type="hidden" name="id" value={q.id} />
                      <input type="hidden" name="survey_id" value={id} />
                      <button type="submit" className={dangerBtn}>
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>

              <form action={updateQuestion} className="flex flex-col gap-3">
                <input type="hidden" name="id" value={q.id} />
                <input type="hidden" name="survey_id" value={id} />
                <label className="text-xs text-[#5A656B]">
                  {q.kind === "text" ? "Text to display" : "Question"}
                  <textarea name="prompt" rows={q.kind === "text" ? 5 : 2} required defaultValue={q.prompt} className={`mt-1 resize-y ${inputCls}`} />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-[#5A656B]">
                    Help line <span className="text-[#9AA2A6]">(optional)</span>
                    <input name="help" defaultValue={q.help ?? ""} className={`mt-1 ${inputCls}`} />
                  </label>
                  <label className="text-xs text-[#5A656B]">
                    Group label <span className="text-[#9AA2A6]">(consecutive questions with the same label are numbered 4a, 4b…)</span>
                    <input name="group_label" defaultValue={q.group_label ?? ""} className={`mt-1 ${inputCls}`} />
                  </label>
                </div>

                {locked ? (
                  <RuleSummary q={q} ordered={ordered} nameOf={nameOf} />
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="text-xs text-[#5A656B]">
                        Type{" "}
                        <select name="kind" defaultValue={q.kind} className={smallInputCls}>
                          {QUESTION_KINDS.map((k) => (
                            <option key={k.value} value={k.value}>
                              {k.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      {q.kind !== "text" ? (
                        <label className="flex items-center gap-1.5 text-xs text-[#5A656B]">
                          <input type="checkbox" name="required" defaultChecked={q.required} className="accent-[#023069]" />
                          Required
                        </label>
                      ) : null}
                    </div>
                    {earlierSelects.length > 0 ? (
                      <RulePicker
                        name="show_if"
                        title="Show only if… (tick options from ONE earlier question; leave all unticked to always show)"
                        selected={q.show_if_option_ids ?? []}
                        candidates={earlierSelects}
                        nameOf={nameOf}
                      />
                    ) : null}
                    {earlierSelects.length > 0 && q.kind !== "text" ? (
                      <RulePicker
                        name="required_if"
                        title="Required only if… (same idea; use when it's optional otherwise)"
                        selected={q.required_if_option_ids ?? []}
                        candidates={earlierSelects}
                        nameOf={nameOf}
                      />
                    ) : null}
                  </>
                )}
                <button type="submit" className={`self-start ${smallBtn}`}>
                  {locked ? "Save wording" : "Save question"}
                </button>
              </form>

              {isSelectKind(q.kind) ? (
                <div className="mt-4 border-t border-[#F4F6F7] pt-3">
                  <p className="mb-2 text-xs font-medium text-[#5A656B]">Options</p>
                  <ul className="flex flex-col gap-2">
                    {q.options.map((o, oi) => (
                      <li key={o.id} className="flex flex-wrap items-center gap-1.5">
                        <form action={updateOption} className="flex flex-1 flex-wrap items-center gap-1.5">
                          <input type="hidden" name="id" value={o.id} />
                          <input type="hidden" name="survey_id" value={id} />
                          <input name="label" required defaultValue={o.label} aria-label="Option label" className={`min-w-0 flex-1 ${smallInputCls}`} />
                          {q.kind === "multi_select" ? (
                            locked ? (
                              o.exclusive ? <span className="text-[11px] text-[#9AA2A6]">exclusive</span> : null
                            ) : (
                              <label className="flex items-center gap-1 text-[11px] text-[#5A656B]" title="Ticking it clears and disables the others (e.g. “None of these”)">
                                <input type="checkbox" name="exclusive" defaultChecked={o.exclusive} className="accent-[#023069]" />
                                exclusive
                              </label>
                            )
                          ) : null}
                          <button type="submit" className={smallBtn}>
                            Save
                          </button>
                        </form>
                        {!locked ? (
                          <>
                            <form action={moveOption}>
                              <input type="hidden" name="id" value={o.id} />
                              <input type="hidden" name="survey_id" value={id} />
                              <input type="hidden" name="dir" value="up" />
                              <button type="submit" className={smallBtn} disabled={oi === 0} aria-label="Move option up">
                                ↑
                              </button>
                            </form>
                            <form action={moveOption}>
                              <input type="hidden" name="id" value={o.id} />
                              <input type="hidden" name="survey_id" value={id} />
                              <input type="hidden" name="dir" value="down" />
                              <button type="submit" className={smallBtn} disabled={oi === q.options.length - 1} aria-label="Move option down">
                                ↓
                              </button>
                            </form>
                            <form action={deleteOption}>
                              <input type="hidden" name="id" value={o.id} />
                              <input type="hidden" name="survey_id" value={id} />
                              <button type="submit" className={dangerBtn} aria-label="Delete option">
                                ✕
                              </button>
                            </form>
                          </>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  {!locked ? (
                    <form action={addOption} className="mt-2 flex flex-wrap items-center gap-1.5">
                      <input type="hidden" name="survey_id" value={id} />
                      <input type="hidden" name="question_id" value={q.id} />
                      <input name="label" required placeholder="New option" aria-label="New option" className={`min-w-0 flex-1 ${smallInputCls}`} />
                      {q.kind === "multi_select" ? (
                        <label className="flex items-center gap-1 text-[11px] text-[#5A656B]">
                          <input type="checkbox" name="exclusive" className="accent-[#023069]" />
                          exclusive
                        </label>
                      ) : null}
                      <button type="submit" className={smallBtn}>
                        Add option
                      </button>
                    </form>
                  ) : null}
                </div>
              ) : null}
            </div>
          );
        })}
      </section>

      {!locked ? (
        <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
          <h2 className="font-display font-semibold text-[#0E151B]">Add a question</h2>
          <form action={addQuestion} className="mt-3 flex flex-col gap-3">
            <input type="hidden" name="survey_id" value={id} />
            <div className="flex flex-wrap items-center gap-4">
              <label className="text-xs text-[#5A656B]">
                Type{" "}
                <select name="kind" defaultValue="open_text" className={smallInputCls}>
                  {QUESTION_KINDS.map((k) => (
                    <option key={k.value} value={k.value}>
                      {k.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-1.5 text-xs text-[#5A656B]">
                <input type="checkbox" name="required" className="accent-[#023069]" />
                Required
              </label>
            </div>
            <label className="text-xs text-[#5A656B]">
              Question (or text to display)
              <textarea name="prompt" rows={2} required className={`mt-1 resize-y ${inputCls}`} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs text-[#5A656B]">
                Help line <span className="text-[#9AA2A6]">(optional)</span>
                <input name="help" className={`mt-1 ${inputCls}`} />
              </label>
              <label className="text-xs text-[#5A656B]">
                Group label <span className="text-[#9AA2A6]">(optional)</span>
                <input name="group_label" className={`mt-1 ${inputCls}`} />
              </label>
            </div>
            <label className="text-xs text-[#5A656B]">
              Options <span className="text-[#9AA2A6]">(select types only — one per line; mark “exclusive” after adding)</span>
              <textarea name="options" rows={4} className={`mt-1 resize-y ${inputCls}`} />
            </label>
            <p className="text-[11px] text-[#9AA2A6]">Show-if and required-if rules are set on the question after it&apos;s added.</p>
            <button type="submit" className={`self-start ${primaryBtn}`}>
              Add question
            </button>
          </form>
        </section>
      ) : null}

      {!locked ? (
        <section className="rounded-2xl border border-[#F2D8D3] bg-white p-6">
          <h2 className="font-display font-semibold text-[#0E151B]">Delete survey</h2>
          <p className="mt-1 text-xs text-[#9AA2A6]">Removes the survey and its questions. Only possible while it has no responses.</p>
          <form action={deleteSurvey} className="mt-3">
            <input type="hidden" name="id" value={id} />
            <button type="submit" className={dangerBtn}>
              Delete this survey
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}

/** Checkbox list of options from earlier select questions (one rule per list). */
function RulePicker({
  name,
  title,
  selected,
  candidates,
  nameOf,
}: {
  name: string;
  title: string;
  selected: string[];
  candidates: SurveyQuestion[];
  nameOf: (q: SurveyQuestion) => string;
}) {
  return (
    <details className="rounded-lg border border-[#EEF1F2] px-3 py-2" open={selected.length > 0}>
      <summary className="cursor-pointer text-xs font-medium text-[#5A656B]">
        {title}
        {selected.length > 0 ? <span className="ml-1 text-[#023069]">({selected.length} ticked)</span> : null}
      </summary>
      <div className="mt-2 flex flex-col gap-2">
        {candidates.map((c) => (
          <div key={c.id}>
            <p className="text-[11px] font-semibold text-[#3A4147]">
              {nameOf(c)}. {c.prompt.length > 80 ? `${c.prompt.slice(0, 80)}…` : c.prompt}
            </p>
            <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1">
              {c.options.map((o) => (
                <label key={o.id} className="flex items-center gap-1 text-[11px] text-[#5A656B]">
                  <input type="checkbox" name={name} value={o.id} defaultChecked={selected.includes(o.id)} className="accent-[#023069]" />
                  {o.label}
                </label>
              ))}
            </div>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Read-only description of a question's rules (locked surveys). */
function RuleSummary({
  q,
  ordered,
  nameOf,
}: {
  q: SurveyQuestion;
  ordered: SurveyQuestion[];
  nameOf: (q: SurveyQuestion) => string;
}) {
  const describe = (qid: string | null, ids: string[] | null) => {
    const target = ordered.find((x) => x.id === qid);
    if (!target || !ids?.length) return null;
    const opts = target.options.filter((o) => ids.includes(o.id)).map((o) => `“${o.label}”`);
    return `${nameOf(target)} includes ${opts.join(" or ")}`;
  };
  const show = describe(q.show_if_question_id, q.show_if_option_ids);
  const req = describe(q.required_if_question_id, q.required_if_option_ids);
  return (
    <p className="text-xs text-[#9AA2A6]">
      {q.kind !== "text" ? (q.required ? "Required." : "Optional.") : null}
      {show ? ` Shown only if ${show}.` : null}
      {req ? ` Required if ${req}.` : null}
    </p>
  );
}
