"use server";

import { revalidatePath } from "next/cache";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { loadQuestions, loadSurvey, viewerZone } from "@/lib/surveys-server";
import {
  formatClosing,
  parseAnswersPayload,
  savedMessage,
  surveyPhase,
  toRpcAnswers,
  validateAnswers,
} from "@/lib/surveys";

export type SurveySubmitState = {
  ok?: boolean;
  message?: string;
  errors?: Record<string, string>;
};

/**
 * Save (or update) the signed-in member's response. Runs as the member (RLS):
 * the save_survey_response RPC writes only their own rows, and the database
 * refuses it once the survey has closed, whatever this code thinks.
 */
export async function submitSurvey(
  _prev: SurveySubmitState,
  formData: FormData,
): Promise<SurveySubmitState> {
  const member = await requirePageEnabled("/surveys");
  const surveyId = String(formData.get("survey_id") ?? "");
  const answers = parseAnswersPayload(String(formData.get("answers") ?? ""));
  if (!surveyId || !answers) return { ok: false, message: "Something went wrong — reload and try again." };

  const supabase = await createClient();
  const survey = await loadSurvey(supabase, surveyId);
  if (!survey) return { ok: false, message: "That survey no longer exists." };
  if (surveyPhase(survey, Date.now()) !== "open" || !survey.closes_at) {
    return { ok: false, message: "This survey is closed, so answers can no longer be changed." };
  }

  const questions = await loadQuestions(supabase, surveyId);
  const result = validateAnswers(questions, answers);
  if (!result.ok) {
    return {
      ok: false,
      message: "Some answers need attention — see the highlighted questions.",
      errors: result.errors,
    };
  }

  const { error } = await supabase.rpc("save_survey_response", {
    p_survey_id: surveyId,
    p_answers: toRpcAnswers(result.answers),
  });
  if (error) {
    return {
      ok: false,
      message: /not open/i.test(error.message)
        ? "This survey has just closed, so your answers weren't saved."
        : "Couldn't save your answers — try again.",
    };
  }

  revalidatePath("/surveys");
  revalidatePath(`/surveys/${surveyId}`);
  revalidatePath("/dashboard");
  return { ok: true, message: savedMessage(formatClosing(survey.closes_at, viewerZone(member))) };
}
