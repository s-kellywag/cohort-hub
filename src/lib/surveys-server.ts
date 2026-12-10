import "server-only";

import { createClient } from "@/lib/db/server";
import { getPageFlags } from "@/lib/flags";
import { isPageVisible } from "@/lib/pages";
import type {
  MemberRow,
  SurveyOptionRow,
  SurveyQuestionRow,
  SurveyRow,
} from "@/lib/db/types";
import type { CalEvent } from "@/lib/calendar/types";
import {
  formatClosing,
  safeZone,
  surveyBanner,
  surveyPhase,
  type SurveyQuestion,
} from "@/lib/surveys";

// Data access for surveys. Everything here uses the request-scoped client, so
// RLS decides what the viewer sees: members never get drafts, other members'
// rows, or open-text answers.

export const SURVEY_COLUMNS =
  "id, title, intro, status, opens_at, closes_at, notified_at, created_by, created_at";
const QUESTION_COLUMNS =
  "id, survey_id, position, group_label, kind, prompt, help, required, " +
  "show_if_question_id, show_if_option_ids, required_if_question_id, required_if_option_ids, created_at";

type Db = Awaited<ReturnType<typeof createClient>>;

/** The viewer's zone for dates, falling back to Paris (where the program runs). */
export function viewerZone(member: Pick<MemberRow, "timezone">): string {
  return safeZone(member.timezone, "Europe/Paris");
}

/** One survey's questions with their options, in display order. */
export async function loadQuestions(supabase: Db, surveyId: string): Promise<SurveyQuestion[]> {
  const { data: qData } = await supabase
    .from("survey_questions")
    .select(QUESTION_COLUMNS)
    .eq("survey_id", surveyId)
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  const questions = (qData ?? []) as unknown as SurveyQuestionRow[];
  if (questions.length === 0) return [];
  const { data: oData } = await supabase
    .from("survey_options")
    .select("id, question_id, position, label, exclusive")
    .in(
      "question_id",
      questions.map((q) => q.id),
    )
    .order("position", { ascending: true });
  const options = (oData ?? []) as SurveyOptionRow[];
  return questions.map((q) => ({
    id: q.id,
    position: q.position,
    group_label: q.group_label,
    kind: q.kind,
    prompt: q.prompt,
    help: q.help,
    required: q.required,
    show_if_question_id: q.show_if_question_id,
    show_if_option_ids: q.show_if_option_ids,
    required_if_question_id: q.required_if_question_id,
    required_if_option_ids: q.required_if_option_ids,
    options: options
      .filter((o) => o.question_id === q.id)
      .map((o) => ({ id: o.id, label: o.label, exclusive: o.exclusive, position: o.position })),
  }));
}

export async function loadSurvey(supabase: Db, id: string): Promise<SurveyRow | null> {
  const { data } = await supabase.from("surveys").select(SURVEY_COLUMNS).eq("id", id).maybeSingle();
  return (data as SurveyRow | null) ?? null;
}

/** Is the /surveys page visible to members (flag on)? */
export async function surveysVisibleToMembers(): Promise<boolean> {
  return isPageVisible("/surveys", false, await getPageFlags());
}

export interface DashboardSurveyBanner {
  surveyId: string;
  tone: "new" | "closing";
  text: string;
}

/**
 * Banners for open surveys the member hasn't answered (spec §6). Hidden when
 * the page is switched off for this viewer, so a flag-OFF survey never leaks
 * onto members' dashboards.
 */
export async function getSurveyBanners(member: MemberRow): Promise<DashboardSurveyBanner[]> {
  const flags = await getPageFlags();
  if (!isPageVisible("/surveys", member.role === "admin", flags)) return [];
  const supabase = await createClient();
  const nowIso = new Date().toISOString();
  const [{ data: sData }, { data: rData }] = await Promise.all([
    supabase
      .from("surveys")
      .select(SURVEY_COLUMNS)
      .eq("status", "open")
      .gt("closes_at", nowIso)
      .order("closes_at", { ascending: true }),
    supabase.from("survey_responses").select("survey_id").eq("member_id", member.id),
  ]);
  const responded = new Set((rData ?? []).map((r) => r.survey_id as string));
  const zone = viewerZone(member);
  const nowMs = Date.parse(nowIso);
  const out: DashboardSurveyBanner[] = [];
  for (const s of (sData ?? []) as SurveyRow[]) {
    if (!s.closes_at) continue;
    const b = surveyBanner(
      { title: s.title, closes_at: s.closes_at },
      responded.has(s.id),
      nowMs,
      formatClosing(s.closes_at, zone),
    );
    if (b) out.push({ surveyId: s.id, ...b });
  }
  return out;
}

/**
 * Survey closing times on the hub calendar (voting purple, with governance).
 * Drafts are excluded explicitly: admins can read them, but they aren't real yet.
 */
export async function getSurveyCalendarEvents(): Promise<CalEvent[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("surveys")
    .select("id, title, status, closes_at")
    .neq("status", "draft")
    .not("closes_at", "is", null);
  const nowMs = Date.now();
  return ((data ?? []) as Pick<SurveyRow, "id" | "title" | "status" | "closes_at">[]).map((s) => {
    const closed = surveyPhase(s, nowMs) === "closed";
    return {
      id: `survey:${s.id}`,
      title: `🗳️ ${closed ? "Survey closed" : "Survey closes"}: ${s.title}`,
      start: s.closes_at!,
      allDay: false,
      source: "governance" as const,
    };
  });
}
