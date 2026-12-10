import Link from "next/link";
import { notFound } from "next/navigation";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { loadQuestions, loadSurvey, viewerZone } from "@/lib/surveys-server";
import {
  formatClosing,
  formatDay,
  layoutSurvey,
  PRIVACY_LINE,
  surveyPhase,
  talliesFromCounts,
  type Answers,
  type CountRow,
  type SurveyQuestion,
} from "@/lib/surveys";
import { SurveyForm } from "../SurveyForm";
import { ResultsBars } from "../ResultsBars";

export const metadata = { title: "Survey" };

export default async function SurveyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const member = await requirePageEnabled("/surveys");
  const isAdmin = member.role === "admin";
  const supabase = await createClient();

  // RLS returns nothing for a draft unless the viewer is an admin.
  const survey = await loadSurvey(supabase, id);
  if (!survey) notFound();
  const phase = surveyPhase(survey, new Date().getTime());
  if (phase === "draft" && !isAdmin) notFound();

  const zone = viewerZone(member);
  const questions = await loadQuestions(supabase, id);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-5">
      <Link href="/surveys" className="text-sm font-semibold text-[#023069] hover:underline">
        ← All surveys
      </Link>
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">{survey.title}</h1>
        {phase === "open" && survey.closes_at ? (
          <p className="mt-1 text-sm text-[#5A656B]">Closes {formatClosing(survey.closes_at, zone)}</p>
        ) : null}
        {phase === "closed" ? (
          <p className="mt-1 text-sm font-semibold text-[#5A656B]">
            Closed on {survey.closes_at ? formatDay(survey.closes_at, zone) : "—"}
          </p>
        ) : null}
        {phase === "draft" ? (
          <p className="mt-1 text-sm font-semibold text-[#B0792E]">Draft — only admins can see this.</p>
        ) : null}
        {isAdmin ? (
          <Link href={`/admin/surveys/${id}`} className="mt-1 inline-block text-xs font-semibold text-[#023069] hover:underline">
            Edit or see results (admin) →
          </Link>
        ) : null}
      </div>

      {phase === "closed" ? (
        <ClosedSummary surveyId={id} questions={questions} />
      ) : (
        <OpenSurvey
          surveyId={id}
          memberId={member.id}
          intro={survey.intro}
          questions={questions}
          preview={phase === "draft"}
        />
      )}
    </div>
  );
}

async function OpenSurvey({
  surveyId,
  memberId,
  intro,
  questions,
  preview,
}: {
  surveyId: string;
  memberId: string;
  intro: string | null;
  questions: SurveyQuestion[];
  preview: boolean;
}) {
  const supabase = await createClient();
  const [{ data: resp }, { data: ans }] = await Promise.all([
    supabase
      .from("survey_responses")
      .select("updated_at")
      .eq("survey_id", surveyId)
      .eq("member_id", memberId)
      .maybeSingle(),
    supabase
      .from("survey_answers")
      .select("question_id, option_ids, text_value")
      .eq("survey_id", surveyId)
      .eq("member_id", memberId),
  ]);
  const initialAnswers: Answers = {};
  for (const a of (ans ?? []) as { question_id: string; option_ids: string[] | null; text_value: string | null }[]) {
    if ((a.option_ids?.length ?? 0) > 0 || a.text_value) {
      initialAnswers[a.question_id] = { optionIds: a.option_ids ?? [], text: a.text_value };
    }
  }

  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-[#E5E9EB] bg-white p-6">
      <p className="rounded-xl border border-[#CFDFE6] bg-[#E7EDF1] px-4 py-3 text-sm text-[#02214A]">
        🔒 {PRIVACY_LINE}
      </p>
      {intro ? <p className="whitespace-pre-line text-sm leading-relaxed text-[#3A4147]">{intro}</p> : null}
      {resp ? (
        <p className="text-xs text-[#023069]">
          ✓ You&apos;ve answered this survey. You can change your answers below until it closes.
        </p>
      ) : null}
      {questions.length === 0 ? (
        <p className="text-sm text-[#9AA2A6]">This survey has no questions yet.</p>
      ) : (
        <SurveyForm
          surveyId={surveyId}
          questions={questions}
          initialAnswers={initialAnswers}
          responded={Boolean(resp)}
          preview={preview}
        />
      )}
    </section>
  );
}

/** After closing: totals for the select questions only, from the aggregate view. */
async function ClosedSummary({ surveyId, questions }: { surveyId: string; questions: SurveyQuestion[] }) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("survey_option_counts")
    .select("question_id, option_id, votes, answered, responses")
    .eq("survey_id", surveyId);
  const counts = (data ?? []) as (CountRow & { responses: number })[];
  const responses = counts[0]?.responses ?? 0;
  const tallies = talliesFromCounts(questions, counts);
  const blocks = layoutSurvey(questions);

  const items: { label: string; prompt: string; groupLabel?: string; questionId: string }[] = [];
  for (const b of blocks) {
    if (b.type === "question" && tallies.has(b.question.id)) {
      items.push({ label: b.number, prompt: b.question.prompt, questionId: b.question.id });
    }
    if (b.type === "group") {
      for (const i of b.items) {
        if (i.label && tallies.has(i.question.id)) {
          items.push({ label: i.label, prompt: i.question.prompt, groupLabel: b.label, questionId: i.question.id });
        }
      }
    }
  }

  return (
    <section className="flex flex-col gap-5 rounded-2xl border border-[#E5E9EB] bg-white p-6">
      <div>
        <h2 className="font-display text-lg font-semibold text-[#0E151B]">Results</h2>
        <p className="mt-0.5 text-sm text-[#5A656B]">
          {responses} {responses === 1 ? "response" : "responses"}. Totals for the multiple-choice
          questions; written answers go to the reps only.
        </p>
      </div>
      {items.length === 0 ? (
        <p className="text-sm text-[#9AA2A6]">This survey had no multiple-choice questions.</p>
      ) : (
        items.map((it) => (
          <div key={it.questionId}>
            {it.groupLabel ? (
              <p className="text-[11px] font-bold uppercase tracking-wide text-[#9AA2A6]">{it.groupLabel}</p>
            ) : null}
            <p className="mb-2 text-sm font-semibold text-[#0E151B]">
              <span className="mr-1.5 text-[#023069]">{it.label}.</span>
              {it.prompt}
            </p>
            <ResultsBars tally={tallies.get(it.questionId)!} />
          </div>
        ))
      )}
    </section>
  );
}
