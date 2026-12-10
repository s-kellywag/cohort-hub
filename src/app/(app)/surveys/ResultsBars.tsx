import type { QuestionTally } from "@/lib/surveys";

/** Counts + percentages for one select question (member summary and admin results). */
export function ResultsBars({ tally }: { tally: QuestionTally }) {
  const max = Math.max(1, ...tally.options.map((o) => o.count));
  return (
    <div>
      <ul className="flex flex-col gap-1.5">
        {tally.options.map((o) => (
          <li key={o.optionId} className="text-xs">
            <div className="mb-0.5 flex items-baseline justify-between gap-3">
              <span className="text-[#1E262C]">{o.label}</span>
              <span className="shrink-0 tabular-nums text-[#5A656B]">
                {o.count} · {o.percent}%
              </span>
            </div>
            <span className="flex h-2.5 overflow-hidden rounded bg-[#F1F3F4]">
              <span
                className="h-full rounded bg-[#023069]"
                style={{ width: `${Math.round((o.count / max) * 100)}%` }}
              />
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-[#9AA2A6]">
        {tally.answered} {tally.answered === 1 ? "person" : "people"} answered · percentages are of
        those who answered
      </p>
    </div>
  );
}
