import Link from "next/link";
import { createClient } from "@/lib/db/server";
import type { SurveyRow } from "@/lib/db/types";
import { SURVEY_COLUMNS } from "@/lib/surveys-server";
import { surveyPhase } from "@/lib/surveys";
import { CollapsibleSection } from "./CollapsibleSection";
import { PhaseBadge } from "./surveys/ui";

/** Admin console card: survey list at a glance + link to the survey builder. */
export async function SurveysAdmin() {
  const supabase = await createClient();
  const [{ data: sData }, { data: rData }, { count: cohort }] = await Promise.all([
    supabase.from("surveys").select(SURVEY_COLUMNS).order("created_at", { ascending: false }).limit(5),
    supabase.from("survey_responses").select("survey_id"),
    supabase.from("members").select("id", { count: "exact", head: true }).is("archived_at", null),
  ]);
  const surveys = (sData ?? []) as SurveyRow[];
  const counts = new Map<string, number>();
  for (const r of (rData ?? []) as { survey_id: string }[]) {
    counts.set(r.survey_id, (counts.get(r.survey_id) ?? 0) + 1);
  }
  const nowMs = new Date().getTime();

  return (
    <CollapsibleSection title="Surveys" id="surveys">
      <p className="mb-3 text-xs text-[#9AA2A6]">
        One-time cohort surveys. Members only see them once the <strong>/surveys</strong> page is switched on in
        &ldquo;Pages &amp; visibility&rdquo;.
      </p>
      {surveys.length === 0 ? (
        <p className="text-sm text-[#9AA2A6]">No surveys yet.</p>
      ) : (
        <ul className="mb-3 divide-y divide-[#EEF1F2]">
          {surveys.map((s) => {
            const phase = surveyPhase(s, nowMs);
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <Link href={`/admin/surveys/${s.id}`} className="text-[#1E262C] hover:underline">
                  {s.title}
                </Link>
                <span className="flex items-center gap-2 text-xs text-[#5A656B]">
                  {phase !== "draft" ? `${counts.get(s.id) ?? 0} / ${cohort ?? 0}` : null}
                  <PhaseBadge phase={phase} />
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link
        href="/admin/surveys"
        className="inline-block rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
      >
        Manage surveys →
      </Link>
    </CollapsibleSection>
  );
}
