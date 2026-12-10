import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import type { SurveyResponseRow, SurveyRow } from "@/lib/db/types";
import { SURVEY_COLUMNS, viewerZone } from "@/lib/surveys-server";
import { daysLeft, formatClosing, formatDay, surveyPhase } from "@/lib/surveys";

export const metadata = { title: "Surveys" };

export default async function SurveysPage() {
  const member = await requirePageEnabled("/surveys");
  const isAdmin = member.role === "admin";
  const supabase = await createClient();

  // RLS: members get non-draft surveys only; admins also get drafts (preview).
  const [{ data: sData }, { data: rData }] = await Promise.all([
    supabase.from("surveys").select(SURVEY_COLUMNS).order("created_at", { ascending: false }),
    supabase
      .from("survey_responses")
      .select("survey_id, member_id, submitted_at, updated_at")
      .eq("member_id", member.id),
  ]);
  const surveys = (sData ?? []) as SurveyRow[];
  const mine = new Map(((rData ?? []) as SurveyResponseRow[]).map((r) => [r.survey_id, r]));
  const zone = viewerZone(member);
  const nowMs = new Date().getTime();

  const withPhase = surveys.map((s) => ({ s, phase: surveyPhase(s, nowMs) }));
  const open = withPhase.filter((x) => x.phase === "open");
  const closed = withPhase.filter((x) => x.phase === "closed");
  const drafts = isAdmin ? withPhase.filter((x) => x.phase === "draft") : [];

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Surveys</h1>
          <p className="mt-1 text-sm text-[#5A656B]">
            Short cohort surveys from the reps. Answer once; you can change your answers until the
            survey closes.
          </p>
        </div>
        {isAdmin ? (
          <Link href="/admin/surveys" className="text-sm font-semibold text-[#023069] hover:underline">
            Manage surveys →
          </Link>
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="text-[11px] font-bold uppercase tracking-wide text-[#5A656B]">Open</h2>
        {open.length === 0 ? (
          <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
            No open surveys right now.
          </p>
        ) : (
          open.map(({ s }) => {
            const r = mine.get(s.id);
            const left = s.closes_at ? daysLeft(s.closes_at, nowMs) : 0;
            return (
              <Link
                key={s.id}
                href={`/surveys/${s.id}`}
                className="block rounded-2xl border border-[#E5E9EB] bg-white p-5 hover:border-[#023069]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-lg font-semibold text-[#0E151B]">{s.title}</h3>
                  {r ? (
                    <span className="rounded-full bg-[#E7EDF1] px-2.5 py-1 text-xs font-semibold text-[#023069]">
                      ✓ Answered
                    </span>
                  ) : (
                    <span className="rounded-full bg-[#FFF4E0] px-2.5 py-1 text-xs font-semibold text-[#9A6412]">
                      Not answered yet
                    </span>
                  )}
                </div>
                {s.closes_at ? (
                  <p className={`mt-1 text-sm ${left <= 3 ? "font-semibold text-[#B0792E]" : "text-[#5A656B]"}`}>
                    Closes {formatClosing(s.closes_at, zone)}
                    {left <= 3 ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}
                  </p>
                ) : null}
                <p className="mt-2 text-sm font-semibold text-[#023069]">
                  {r ? "Review or change your answers →" : "Answer the survey →"}
                </p>
              </Link>
            );
          })
        )}
      </section>

      {closed.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-[#5A656B]">Closed</h2>
          {closed.map(({ s }) => (
            <Link
              key={s.id}
              href={`/surveys/${s.id}`}
              className="block rounded-2xl border border-[#E5E9EB] bg-white p-5 hover:border-[#023069]"
            >
              <h3 className="font-display font-semibold text-[#0E151B]">{s.title}</h3>
              <p className="mt-1 text-sm text-[#5A656B]">
                {s.closes_at ? `Closed on ${formatDay(s.closes_at, zone)}` : "Closed"}
                {mine.has(s.id) ? " · you answered" : ""} · see the results →
              </p>
            </Link>
          ))}
        </section>
      ) : null}

      {drafts.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-[11px] font-bold uppercase tracking-wide text-[#5A656B]">
            Drafts (admins only)
          </h2>
          {drafts.map(({ s }) => (
            <Link
              key={s.id}
              href={`/surveys/${s.id}`}
              className="block rounded-2xl border border-dashed border-[#D6DBDE] bg-[#FAFAFB] p-5 hover:border-[#023069]"
            >
              <h3 className="font-display font-semibold text-[#0E151B]">{s.title}</h3>
              <p className="mt-1 text-sm text-[#5A656B]">Preview what members will see →</p>
            </Link>
          ))}
        </section>
      ) : null}
    </div>
  );
}
