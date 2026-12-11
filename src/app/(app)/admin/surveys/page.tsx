import { AudienceSelect } from "@/components/AudienceSelect";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import type { SurveyRow } from "@/lib/db/types";
import { SURVEY_COLUMNS, viewerZone } from "@/lib/surveys-server";
import { formatClosing, surveyPhase } from "@/lib/surveys";
import { createSurvey } from "./actions";
import { Flash, PhaseBadge, inputCls, one, primaryBtn } from "./ui";

export const metadata = { title: "Surveys · Admin" };

export default async function AdminSurveysPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const supabase = await createClient();
  const zone = viewerZone(admin);

  const [{ data: sData }, { data: rData }, { count: cohort }] = await Promise.all([
    supabase.from("surveys").select(SURVEY_COLUMNS).order("created_at", { ascending: false }),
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
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div>
        <Link href="/admin" className="text-sm font-semibold text-[#023069] hover:underline">
          ← Admin console
        </Link>
        <h1 className="mt-2 font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Surveys</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Build a survey as a draft, open it, and review results. Members only see surveys once the{" "}
          <strong>/surveys</strong> page is switched on in &ldquo;Pages &amp; visibility&rdquo;.
        </p>
      </div>

      <Flash error={one(sp.error)} saved={one(sp.saved)} />

      <section className="flex flex-col gap-3">
        {surveys.length === 0 ? (
          <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">No surveys yet.</p>
        ) : (
          surveys.map((s) => {
            const phase = surveyPhase(s, nowMs);
            const n = counts.get(s.id) ?? 0;
            return (
              <div key={s.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-semibold text-[#0E151B]">{s.title}</h2>
                  <PhaseBadge phase={phase} />
                </div>
                <p className="mt-1 text-sm text-[#5A656B]">
                  {phase === "draft" ? "Not open yet" : `${phase === "closed" ? "Final count" : "Responses"}: ${n} of ${cohort ?? 0}`}
                  {s.closes_at ? ` · ${phase === "closed" ? "closed" : "closes"} ${formatClosing(s.closes_at, zone)}` : ""}
                </p>
                <div className="mt-3 flex flex-wrap gap-3 text-sm font-semibold">
                  <Link href={`/admin/surveys/${s.id}`} className="text-[#023069] hover:underline">
                    {phase === "draft" ? "Edit questions" : "Edit wording & dates"} →
                  </Link>
                  {phase !== "draft" ? (
                    <Link href={`/admin/surveys/${s.id}/results`} className="text-[#023069] hover:underline">
                      Results →
                    </Link>
                  ) : null}
                  <Link href={`/surveys/${s.id}`} className="text-[#5A656B] hover:underline">
                    Member view →
                  </Link>
                </div>
              </div>
            );
          })
        )}
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="font-display font-semibold text-[#0E151B]">New survey</h2>
        <form action={createSurvey} className="mt-3 flex flex-col gap-3">
          <label className="text-sm text-[#5A656B]">
            Title
            <input name="title" required maxLength={200} className={`mt-1 ${inputCls}`} />
          </label>
          <label className="text-sm text-[#5A656B]">
            Intro <span className="text-xs text-[#9AA2A6]">(optional, shown under the privacy note)</span>
            <textarea name="intro" rows={3} maxLength={4000} className={`mt-1 resize-y ${inputCls}`} />
          </label>
          <label className="text-sm text-[#5A656B]">
            Closes <span className="text-xs text-[#9AA2A6]">(your time zone: {zone.replace(/_/g, " ")}; you can set it later)</span>
            <input name="closes_local" type="datetime-local" className={`mt-1 ${inputCls}`} />
          </label>
          <AudienceSelect />
          <button type="submit" className={`self-start ${primaryBtn}`}>
            Create draft
          </button>
        </form>
      </section>
    </div>
  );
}
