import { type NextRequest } from "next/server";
import { getCurrentMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import type { SurveyResponseRow } from "@/lib/db/types";
import { loadQuestions, loadSurvey } from "@/lib/surveys-server";
import { csvFileName, surveyCsv, type AnswerRow } from "@/lib/surveys";

// Always run fresh; never cached.
export const dynamic = "force-dynamic";

/**
 * CSV export of a survey's responses: one row per respondent, named (admins
 * see who answered what — spec §2). Admin-only, checked HERE on the server —
 * the proxy only checks for a session, and hiding the link is not a control.
 * Reads through the request-scoped client, so RLS is a second gate: a
 * non-admin would get only their own rows even if this check were missing.
 */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const member = await getCurrentMember();
  if (!member || member.archived_at || member.role !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const supabase = await createClient();
  const survey = await loadSurvey(supabase, id);
  if (!survey) return new Response("Not found", { status: 404 });

  const [questions, { data: rData }, { data: aData }, { data: mData }] = await Promise.all([
    loadQuestions(supabase, id),
    supabase
      .from("survey_responses")
      .select("survey_id, member_id, submitted_at, updated_at")
      .eq("survey_id", id)
      .order("submitted_at", { ascending: true }),
    supabase.from("survey_answers").select("member_id, question_id, option_ids, text_value").eq("survey_id", id),
    supabase.from("members").select("id, name, email"),
  ]);
  const people = new Map(((mData ?? []) as { id: string; name: string | null; email: string }[]).map((m) => [m.id, m]));
  const respondents = ((rData ?? []) as SurveyResponseRow[]).map((r) => {
    const p = people.get(r.member_id);
    return {
      memberId: r.member_id,
      name: p?.name?.trim() || "",
      email: p?.email ?? "",
      submittedAt: r.submitted_at,
      updatedAt: r.updated_at,
    };
  });

  const csv = surveyCsv(questions, respondents, (aData ?? []) as AnswerRow[]);
  const filename = csvFileName(survey.title, new Date().toISOString());
  // UTF-8 BOM so Excel opens accented names correctly.
  return new Response(`﻿${csv}`, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
