"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { notifyAllMembers } from "@/lib/topics";
import { postCohort } from "@/lib/cohort-scope";
import {
  loadQuestions,
  loadSurvey,
  surveysVisibleToMembers,
  viewerZone,
} from "@/lib/surveys-server";
import {
  formatClosing,
  isSelectKind,
  moveId,
  openProblems,
  QUESTION_KINDS,
  resolveRule,
  sortQuestions,
  surveyPhase,
  zonedWallClockToIso,
  type QuestionKind,
} from "@/lib/surveys";

// Admin survey management. Every action starts with requireAdmin() and then
// uses the request-scoped client, so RLS (surveys_admin_write etc.) is the
// real gate and the database triggers enforce the structure lock and
// lifecycle. The only service-role use is clearResponses (see there).

type Db = Awaited<ReturnType<typeof createClient>>;

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

function back(surveyId: string | null, msg: { error?: string; saved?: string }, page = ""): never {
  const qs = new URLSearchParams();
  if (msg.error) qs.set("error", msg.error);
  if (msg.saved) qs.set("saved", msg.saved);
  const base = surveyId ? `/admin/surveys/${surveyId}${page}` : "/admin/surveys";
  const query = qs.toString();
  redirect(query ? `${base}?${query}` : base);
}

function refresh(surveyId?: string) {
  revalidatePath("/admin/surveys");
  revalidatePath("/admin");
  revalidatePath("/surveys");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  if (surveyId) {
    revalidatePath(`/admin/surveys/${surveyId}`);
    revalidatePath(`/admin/surveys/${surveyId}/results`);
    revalidatePath(`/surveys/${surveyId}`);
  }
}

async function hasResponses(supabase: Db, surveyId: string): Promise<boolean> {
  const { count } = await supabase
    .from("survey_responses")
    .select("member_id", { count: "exact", head: true })
    .eq("survey_id", surveyId);
  return (count ?? 0) > 0;
}

/** The admin's closing date+time (their own timezone) → UTC ISO, or an error. */
function parseClosing(fd: FormData, zone: string): { iso: string | null; error?: string } {
  const local = str(fd, "closes_local");
  if (!local) return { iso: null };
  const iso = zonedWallClockToIso(local, zone);
  return iso ? { iso } : { iso: null, error: "That closing date and time isn't valid." };
}

/** Send the "new survey" notification once, and only when members can see the page. */
async function notifyIfVisible(supabase: Db, surveyId: string, zone: string): Promise<boolean> {
  const survey = await loadSurvey(supabase, surveyId);
  if (!survey || survey.notified_at || !survey.closes_at) return false;
  if (surveyPhase(survey, Date.now()) !== "open") return false;
  if (!(await surveysVisibleToMembers())) return false;
  const { data: scope } = await supabase.from("surveys").select("cohort_id").eq("id", surveyId).maybeSingle();
  if (!scope) return false;
  await notifyAllMembers(
    (scope.cohort_id as string | null) ?? null,
    "survey",
    `New survey: ${survey.title} — closes ${formatClosing(survey.closes_at, zone)}`,
    `/surveys/${surveyId}`,
  );
  await supabase.from("surveys").update({ notified_at: new Date().toISOString() }).eq("id", surveyId);
  return true;
}

// ---------------------------------------------------------------------------
// Surveys
// ---------------------------------------------------------------------------

export async function createSurvey(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  const title = str(fd, "title");
  const intro = str(fd, "intro") || null;
  if (!title) back(null, { error: "Give the survey a title." });
  const { iso, error } = parseClosing(fd, viewerZone(admin));
  if (error) back(null, { error });
  const supabase = await createClient();
  const { data, error: dbError } = await supabase
    .from("surveys")
    .insert({
      title: title.slice(0, 200),
      intro,
      closes_at: iso,
      created_by: admin.id,
      cohort_id: postCohort(fd.get("audience"), admin.cohort_id, true),
    })
    .select("id")
    .single();
  if (dbError || !data) back(null, { error: "Couldn't create the survey." });
  refresh();
  back(data.id as string, { saved: "Draft created. Add questions, then open it." });
}

export async function updateSurveyMeta(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  const title = str(fd, "title");
  if (!id) return;
  if (!title) back(id, { error: "The title can't be empty." });
  const zone = viewerZone(admin);
  const { iso, error } = parseClosing(fd, zone);
  if (error) back(id, { error });

  const supabase = await createClient();
  const survey = await loadSurvey(supabase, id);
  if (!survey) back(null, { error: "That survey no longer exists." });

  const patch: Record<string, unknown> = { title: title.slice(0, 200), intro: str(fd, "intro") || null };
  let note = "Saved.";
  if (iso) {
    patch.closes_at = iso;
    // Reopen: a live survey whose closing time moves into the future is open again.
    if (survey.status !== "draft" && Date.parse(iso) > Date.now()) {
      patch.status = "open";
      if (surveyPhase(survey, Date.now()) === "closed") note = "Saved. The survey is open again.";
    }
  } else if (survey.status !== "draft") {
    back(id, { error: "A live survey needs a closing date and time." });
  } else {
    patch.closes_at = null;
  }

  const { error: dbError } = await supabase.from("surveys").update(patch).eq("id", id);
  if (dbError) back(id, { error: "Couldn't save the survey details." });
  refresh(id);
  back(id, { saved: note });
}

export async function openSurvey(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  if (!id) return;
  const supabase = await createClient();
  const survey = await loadSurvey(supabase, id);
  if (!survey) back(null, { error: "That survey no longer exists." });
  const questions = await loadQuestions(supabase, id);
  const problems = openProblems(questions, survey.closes_at, Date.now());
  if (problems.length) back(id, { error: `Not ready to open: ${problems.join(" ")}` });

  const { error } = await supabase
    .from("surveys")
    .update({ status: "open", opens_at: survey.opens_at ?? new Date().toISOString() })
    .eq("id", id);
  if (error) back(id, { error: "Couldn't open the survey." });

  const zone = viewerZone(admin);
  const notified = await notifyIfVisible(supabase, id, zone);
  refresh(id);
  back(id, {
    saved: notified
      ? "Survey is open. Members were notified."
      : "Survey is open. Members were NOT notified because the Surveys page is hidden from them — switch it on in Pages & visibility, then use “Notify members now”.",
  });
}

export async function notifySurveyNow(fd: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = str(fd, "id");
  if (!id) return;
  const supabase = await createClient();
  const sent = await notifyIfVisible(supabase, id, viewerZone(admin));
  refresh(id);
  back(id, sent
    ? { saved: "Members were notified." }
    : { error: "Not sent: the survey must be open, not already announced, and the Surveys page switched on for members." });
}

export async function closeSurvey(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  if (!id) return;
  const supabase = await createClient();
  const survey = await loadSurvey(supabase, id);
  if (!survey || survey.status === "draft") back(id, { error: "Only an open survey can be closed." });
  const { error } = await supabase
    .from("surveys")
    .update({ status: "closed", closes_at: new Date().toISOString() })
    .eq("id", id);
  if (error) back(id, { error: "Couldn't close the survey." });
  refresh(id);
  back(id, { saved: "Survey closed. Members now see the multiple-choice totals." });
}

export async function deleteSurvey(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  if (!id) return;
  const supabase = await createClient();
  if (await hasResponses(supabase, id)) {
    back(id, { error: "This survey has responses. Clear them first if you really want to delete it." });
  }
  const { error } = await supabase.from("surveys").delete().eq("id", id);
  if (error) back(id, { error: "Couldn't delete the survey." });
  refresh();
  back(null, { saved: "Survey deleted." });
}

/**
 * Delete every response (and, by cascade, every answer) for a survey.
 * Service role: survey_responses/survey_answers deliberately have NO DELETE
 * policy (responses are member-owned; handover §8), so an admin reset can only
 * go through the admin client — exactly as clearPollResponses does for
 * class-time polls. requireAdmin() above is the gate.
 */
export async function clearResponses(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  if (!id) return;
  if (str(fd, "confirm") !== "CLEAR") back(id, { error: "Type CLEAR to confirm." }, "/results");
  // The service key skips access rules: first prove this admin may manage the
  // survey (the access rules only return surveys of their cohort or shared with every cohort).
  if (!(await loadSurvey(await createClient(), id))) back(id, { error: "Survey not found." }, "/results");
  const adminDb = createAdminClient();
  const { error } = await adminDb.from("survey_responses").delete().eq("survey_id", id);
  if (error) back(id, { error: "Couldn't clear the responses." }, "/results");
  refresh(id);
  back(id, { saved: "All responses cleared. Questions can be restructured again." }, "/results");
}

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------

function parseKind(v: string): QuestionKind | null {
  return QUESTION_KINDS.some((k) => k.value === v) ? (v as QuestionKind) : null;
}

export async function addQuestion(fd: FormData): Promise<void> {
  await requireAdmin();
  const surveyId = str(fd, "survey_id");
  const kind = parseKind(str(fd, "kind"));
  const prompt = str(fd, "prompt");
  if (!surveyId) return;
  if (!kind) back(surveyId, { error: "Choose a question type." });
  if (!prompt) back(surveyId, { error: "Write the question (or the text to display)." });
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so questions can't be added." });
  }
  const questions = await loadQuestions(supabase, surveyId);
  const position = questions.reduce((m, q) => Math.max(m, q.position), 0) + 1;
  const { data, error } = await supabase
    .from("survey_questions")
    .insert({
      survey_id: surveyId,
      position,
      kind,
      prompt,
      help: str(fd, "help") || null,
      group_label: str(fd, "group_label") || null,
      required: kind !== "text" && fd.get("required") === "on",
    })
    .select("id")
    .single();
  if (error || !data) back(surveyId, { error: "Couldn't add the question." });

  // Optional: options, one per line (select kinds only).
  if (isSelectKind(kind)) {
    const labels = str(fd, "options")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 50);
    if (labels.length) {
      await supabase.from("survey_options").insert(
        labels.map((label, i) => ({ question_id: data.id, position: i + 1, label: label.slice(0, 500) })),
      );
    }
  }
  refresh(surveyId);
  back(surveyId, { saved: "Question added." });
}

export async function updateQuestion(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  const surveyId = str(fd, "survey_id");
  if (!id || !surveyId) return;
  const prompt = str(fd, "prompt");
  if (!prompt) back(surveyId, { error: "The question text can't be empty." });

  const supabase = await createClient();
  const wording = {
    prompt,
    help: str(fd, "help") || null,
    group_label: str(fd, "group_label") || null,
  };

  // Locked: wording only. Structural fields aren't even sent, so the trigger
  // has nothing to refuse.
  if (await hasResponses(supabase, surveyId)) {
    const { error } = await supabase.from("survey_questions").update(wording).eq("id", id);
    if (error) back(surveyId, { error: "Couldn't save the wording." });
    refresh(surveyId);
    back(surveyId, { saved: "Wording saved." });
  }

  const questions = await loadQuestions(supabase, surveyId);
  const q = questions.find((x) => x.id === id);
  if (!q) back(surveyId, { error: "That question no longer exists." });
  const kind = parseKind(str(fd, "kind")) ?? q.kind;

  const showIf = resolveRule(questions, q, fd.getAll("show_if").map(String));
  if (!showIf.ok) back(surveyId, { error: `Show-if: ${showIf.message}` });
  const requiredIf = resolveRule(questions, q, fd.getAll("required_if").map(String));
  if (!requiredIf.ok) back(surveyId, { error: `Required-if: ${requiredIf.message}` });

  const { error } = await supabase
    .from("survey_questions")
    .update({
      ...wording,
      kind,
      required: kind !== "text" && fd.get("required") === "on",
      show_if_question_id: showIf.questionId,
      show_if_option_ids: showIf.optionIds,
      required_if_question_id: kind === "text" ? null : requiredIf.questionId,
      required_if_option_ids: kind === "text" ? null : requiredIf.optionIds,
    })
    .eq("id", id);
  if (error) back(surveyId, { error: "Couldn't save the question." });

  // No longer a select question: drop its options and any rules that used them.
  if (isSelectKind(q.kind) && !isSelectKind(kind)) {
    await clearRulesPointingAt(supabase, questions, id);
    await supabase.from("survey_options").delete().eq("question_id", id);
  }
  refresh(surveyId);
  back(surveyId, { saved: "Question saved." });
}

/** Remove show-if / required-if rules on other questions that point at `targetId`. */
async function clearRulesPointingAt(
  supabase: Db,
  questions: { id: string; show_if_question_id: string | null; required_if_question_id: string | null }[],
  targetId: string,
): Promise<void> {
  for (const other of questions) {
    const patch: Record<string, null> = {};
    if (other.show_if_question_id === targetId) {
      patch.show_if_question_id = null;
      patch.show_if_option_ids = null;
    }
    if (other.required_if_question_id === targetId) {
      patch.required_if_question_id = null;
      patch.required_if_option_ids = null;
    }
    if (Object.keys(patch).length) {
      await supabase.from("survey_questions").update(patch).eq("id", other.id);
    }
  }
}

export async function moveQuestion(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  const surveyId = str(fd, "survey_id");
  const dir = str(fd, "dir") === "up" ? "up" : "down";
  if (!id || !surveyId) return;
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so questions can't be reordered." });
  }
  const questions = sortQuestions(await loadQuestions(supabase, surveyId));
  const order = moveId(
    questions.map((q) => q.id),
    id,
    dir,
  );
  // Renumber 1..n so positions stay unique and gap-free.
  for (const [i, qid] of order.entries()) {
    const current = questions.find((q) => q.id === qid);
    if (current && current.position !== i + 1) {
      await supabase.from("survey_questions").update({ position: i + 1 }).eq("id", qid);
    }
  }
  refresh(surveyId);
  back(surveyId, {});
}

export async function deleteQuestion(fd: FormData): Promise<void> {
  await requireAdmin();
  const id = str(fd, "id");
  const surveyId = str(fd, "survey_id");
  if (!id || !surveyId) return;
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so questions can't be removed." });
  }
  const questions = await loadQuestions(supabase, surveyId);
  await clearRulesPointingAt(supabase, questions, id);
  const { error } = await supabase.from("survey_questions").delete().eq("id", id);
  if (error) back(surveyId, { error: "Couldn't delete the question." });
  refresh(surveyId);
  back(surveyId, { saved: "Question deleted." });
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

export async function addOption(fd: FormData): Promise<void> {
  await requireAdmin();
  const surveyId = str(fd, "survey_id");
  const questionId = str(fd, "question_id");
  const label = str(fd, "label");
  if (!surveyId || !questionId) return;
  if (!label) back(surveyId, { error: "Write the option text." });
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so options can't be added." });
  }
  const questions = await loadQuestions(supabase, surveyId);
  const q = questions.find((x) => x.id === questionId);
  if (!q || !isSelectKind(q.kind)) back(surveyId, { error: "Options belong to select questions only." });
  const position = q.options.reduce((m, o) => Math.max(m, o.position), 0) + 1;
  const { error } = await supabase.from("survey_options").insert({
    question_id: questionId,
    position,
    label: label.slice(0, 500),
    exclusive: q.kind === "multi_select" && fd.get("exclusive") === "on",
  });
  if (error) back(surveyId, { error: "Couldn't add the option." });
  refresh(surveyId);
  back(surveyId, { saved: "Option added." });
}

export async function updateOption(fd: FormData): Promise<void> {
  await requireAdmin();
  const surveyId = str(fd, "survey_id");
  const id = str(fd, "id");
  const label = str(fd, "label");
  if (!surveyId || !id) return;
  if (!label) back(surveyId, { error: "An option can't be empty." });
  const supabase = await createClient();
  const locked = await hasResponses(supabase, surveyId);
  const patch: Record<string, unknown> = { label: label.slice(0, 500) };
  if (!locked) {
    const questions = await loadQuestions(supabase, surveyId);
    const q = questions.find((x) => x.options.some((o) => o.id === id));
    patch.exclusive = q?.kind === "multi_select" && fd.get("exclusive") === "on";
  }
  const { error } = await supabase.from("survey_options").update(patch).eq("id", id);
  if (error) back(surveyId, { error: "Couldn't save the option." });
  refresh(surveyId);
  back(surveyId, { saved: locked ? "Option wording saved." : "Option saved." });
}

export async function moveOption(fd: FormData): Promise<void> {
  await requireAdmin();
  const surveyId = str(fd, "survey_id");
  const id = str(fd, "id");
  const dir = str(fd, "dir") === "up" ? "up" : "down";
  if (!surveyId || !id) return;
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so options can't be reordered." });
  }
  const questions = await loadQuestions(supabase, surveyId);
  const q = questions.find((x) => x.options.some((o) => o.id === id));
  if (!q) return back(surveyId, {});
  const opts = [...q.options].sort((a, b) => a.position - b.position);
  const order = moveId(
    opts.map((o) => o.id),
    id,
    dir,
  );
  for (const [i, oid] of order.entries()) {
    const current = opts.find((o) => o.id === oid);
    if (current && current.position !== i + 1) {
      await supabase.from("survey_options").update({ position: i + 1 }).eq("id", oid);
    }
  }
  refresh(surveyId);
  back(surveyId, {});
}

export async function deleteOption(fd: FormData): Promise<void> {
  await requireAdmin();
  const surveyId = str(fd, "survey_id");
  const id = str(fd, "id");
  if (!surveyId || !id) return;
  const supabase = await createClient();
  if (await hasResponses(supabase, surveyId)) {
    back(surveyId, { error: "This survey has responses, so options can't be removed." });
  }
  // Drop the option from any rule that names it (and the rule if it empties).
  const questions = await loadQuestions(supabase, surveyId);
  for (const other of questions) {
    const patch: Record<string, unknown> = {};
    if (other.show_if_option_ids?.includes(id)) {
      const rest = other.show_if_option_ids.filter((x) => x !== id);
      patch.show_if_option_ids = rest.length ? rest : null;
      if (!rest.length) patch.show_if_question_id = null;
    }
    if (other.required_if_option_ids?.includes(id)) {
      const rest = other.required_if_option_ids.filter((x) => x !== id);
      patch.required_if_option_ids = rest.length ? rest : null;
      if (!rest.length) patch.required_if_question_id = null;
    }
    if (Object.keys(patch).length) {
      await supabase.from("survey_questions").update(patch).eq("id", other.id);
    }
  }
  const { error } = await supabase.from("survey_options").delete().eq("id", id);
  if (error) back(surveyId, { error: "Couldn't delete the option." });
  refresh(surveyId);
  back(surveyId, { saved: "Option deleted." });
}
