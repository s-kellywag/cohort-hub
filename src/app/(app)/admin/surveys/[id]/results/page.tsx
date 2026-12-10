import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import type { SurveyResponseRow } from "@/lib/db/types";
import { loadQuestions, loadSurvey, viewerZone } from "@/lib/surveys-server";
import {
  formatClosing,
  layoutSurvey,
  surveyPhase,
  tallySurvey,
  type AnswerRow,
  type SurveyQuestion,
} from "@/lib/surveys";
import { outlookList } from "../../../../class-time/outlook";
import { CopyPollSummary } from "../../../CopyPollSummary";
import { ResultsBars } from "../../../../surveys/ResultsBars";
import { clearResponses } from "../../actions";
import { Flash, PhaseBadge, dangerBtn, one, smallInputCls } from "../../ui";

export const metadata = { title: "Survey results · Admin" };

type Person = { id: string; name: string | null; email: string };

export default async function SurveyResultsPage({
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

  // Admin RLS reads every response and answer (named to admins — spec §2).
  const [questions, { data: rData }, { data: aData }, { data: mData }] = await Promise.all([
    loadQuestions(supabase, id),
    supabase.from("survey_responses").select("survey_id, member_id, submitted_at, updated_at").eq("survey_id", id),
    supabase.from("survey_answers").select("member_id, question_id, option_ids, text_value").eq("survey_id", id),
    supabase.from("members").select("id, name, email").is("archived_at", null),
  ]);
  const responses = (rData ?? []) as SurveyResponseRow[];
  const answers = (aData ?? []) as AnswerRow[];
  const members = (mData ?? []) as Person[];
  const byId = new Map(members.map((m) => [m.id, m]));
  const who = (memberId: string) => {
    const m = byId.get(memberId);
    return m?.name?.trim() || m?.email || "Former member";
  };

  const responded = new Set(responses.map((r) => r.member_id));
  const respondedActive = members.filter((m) => responded.has(m.id)).length;
  const nonResponders = members
    .filter((m) => !responded.has(m.id))
    .sort((a, b) => (a.name ?? a.email).localeCompare(b.name ?? b.email));

  const tallies = tallySurvey(questions, answers);
  const blocks = layoutSurvey(questions);
  const zone = viewerZone(admin);
  const phase = surveyPhase(survey, new Date().getTime());

  const entries: { label: string; group?: string; q: SurveyQuestion }[] = [];
  for (const b of blocks) {
    if (b.type === "question") entries.push({ label: b.number, q: b.question });
    if (b.type === "group") {
      for (const i of b.items) if (i.label) entries.push({ label: i.label, group: b.label, q: i.question });
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href={`/admin/surveys/${id}`} className="text-sm font-semibold text-[#023069] hover:underline">
          ← Edit survey
        </Link>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B]">{survey.title}: results</h1>
          <PhaseBadge phase={phase} />
        </div>
        {survey.closes_at ? (
          <p className="mt-1 text-sm text-[#5A656B]">
            {phase === "closed" ? "Closed" : "Closes"} {formatClosing(survey.closes_at, zone)}
          </p>
        ) : null}
      </div>

      <Flash error={one(sp.error)} saved={one(sp.saved)} />

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-[#5A656B]">
            <strong className="text-[#0E151B]">{respondedActive}</strong> of <strong className="text-[#0E151B]">{members.length}</strong>{" "}
            members responded
            {nonResponders.length ? <span className="text-[#9AA2A6]"> · {nonResponders.length} outstanding</span> : null}
          </p>
          {/* A plain link to a route handler that checks admin server-side. */}
          <a href={`/admin/surveys/${id}/export`} className="rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]">
            Download CSV
          </a>
        </div>
        {nonResponders.length ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#F4F6F7] pt-3">
            <span className="text-xs text-[#5A656B]">{nonResponders.length} haven&apos;t responded:</span>
            <CopyPollSummary text={outlookList(nonResponders)} label="Copy emails (Outlook)" />
            <details className="w-full">
              <summary className="cursor-pointer text-xs text-[#9AA2A6]">Show names</summary>
              <p className="mt-1 text-xs text-[#5A656B]">{nonResponders.map((m) => m.name?.trim() || m.email).join(", ")}</p>
            </details>
          </div>
        ) : null}
      </section>

      {entries.map(({ label, group, q }) => {
        const tally = tallies.get(q.id);
        const texts = q.kind === "open_text"
          ? answers.filter((a) => a.question_id === q.id && a.text_value && a.text_value.trim())
              .sort((a, b) => who(a.member_id).localeCompare(who(b.member_id)))
          : [];
        return (
          <section key={q.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-5">
            {group ? <p className="text-[11px] font-bold uppercase tracking-wide text-[#9AA2A6]">{group}</p> : null}
            <h2 className="mb-3 text-sm font-semibold text-[#0E151B]">
              <span className="mr-1.5 text-[#023069]">{label}.</span>
              {q.prompt}
            </h2>
            {tally ? <ResultsBars tally={tally} /> : null}
            {q.kind === "open_text" ? (
              texts.length === 0 ? (
                <p className="text-xs text-[#9AA2A6]">No answers yet.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {texts.map((a) => (
                    <li key={a.member_id} className="rounded-lg bg-[#FAFAFB] px-3 py-2 text-sm text-[#3A4147]">
                      <span className="font-medium text-[#1E262C]">{who(a.member_id)}:</span>{" "}
                      <span className="whitespace-pre-line">{a.text_value}</span>
                    </li>
                  ))}
                </ul>
              )
            ) : null}
          </section>
        );
      })}

      {responses.length > 0 ? (
        <section className="rounded-2xl border border-[#F2D8D3] bg-white p-6">
          <h2 className="font-display font-semibold text-[#0E151B]">Clear responses</h2>
          <p className="mt-1 text-xs text-[#9AA2A6]">
            Deletes every response and answer for this survey (for example after testing). This can&apos;t be undone.
          </p>
          <form action={clearResponses} className="mt-3 flex flex-wrap items-center gap-2">
            <input type="hidden" name="id" value={id} />
            <label className="text-xs text-[#5A656B]">
              Type CLEAR to confirm{" "}
              <input name="confirm" autoComplete="off" className={smallInputCls} />
            </label>
            <button type="submit" className={dangerBtn}>
              Clear all {responses.length} responses
            </button>
          </form>
        </section>
      ) : null}
    </div>
  );
}
