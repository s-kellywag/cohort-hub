"use client";

import { useActionState } from "react";
import { castVote, type VoteResult } from "./actions";

const initial: VoteResult = { ok: true };

/** Colour an option by intent — works for the default Yes/Abstain/No and common synonyms. */
function tone(opt: string): { sel: string; idle: string } {
  const o = opt.toLowerCase();
  if (/\b(yes|up|upvote|agree|for|support|approve|in favou?r)\b/.test(o))
    return {
      sel: "bg-[#023069] text-white border-[#023069]",
      idle: "border-[#CFDFE6] text-[#02214A] hover:bg-[#E7EDF1]",
    };
  if (/\b(no|down|downvote|against|reject|oppose|disagree)\b/.test(o))
    return {
      sel: "bg-[#C0392B] text-white border-[#C0392B]",
      idle: "border-[#E9C9C4] text-[#8E2A20] hover:bg-[#FBEEEC]",
    };
  if (/\b(abstain|neutral|maybe|unsure|pass)\b/.test(o))
    return {
      sel: "bg-[#E8B475] text-[#3A2A12] border-[#E8B475]",
      idle: "border-[#F0E3CE] text-[#8A6A3A] hover:bg-[#FBF6EE]",
    };
  return {
    sel: "bg-slate-700 text-white border-slate-700",
    idle: "border-slate-300 text-slate-700 hover:bg-slate-50",
  };
}

/**
 * Detailed vote control: one button per option (e.g. Yes / Abstain / No) showing
 * its tally, the member's pick highlighted. Tapping your pick again withdraws it.
 * Disabled when voting is closed.
 */
export function VoteControl({
  topicId,
  options,
  myChoice,
  breakdown,
  votingOpen,
}: {
  topicId: string;
  options: string[];
  myChoice: string | null;
  breakdown: Record<string, number>;
  votingOpen: boolean;
}) {
  const [state, action, pending] = useActionState(castVote, initial);

  return (
    <div className="flex w-full flex-col gap-1.5">
      <form action={action} className="flex flex-col gap-1.5">
        <input type="hidden" name="topicId" value={topicId} />
        {options.map((opt) => {
          const selected = myChoice === opt;
          const count = breakdown[opt] ?? 0;
          const t = tone(opt);
          return (
            <button
              key={opt}
              type="submit"
              name="choice"
              value={opt}
              disabled={!votingOpen || pending}
              title={
                votingOpen
                  ? selected
                    ? `Remove your "${opt}" vote`
                    : `Vote "${opt}"`
                  : "Voting is closed on this topic"
              }
              className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                selected ? t.sel : votingOpen ? t.idle : "cursor-not-allowed border-slate-200 text-slate-300"
              } ${pending ? "opacity-60" : ""}`}
            >
              <span className="truncate">
                {selected ? "● " : ""}
                {opt}
              </span>
              <span
                className={`flex-none rounded-full px-1.5 py-0.5 text-[11px] tabular-nums ${
                  selected ? "bg-white/25" : "bg-slate-100 text-slate-600"
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </form>
      {!votingOpen ? (
        <span className="text-center text-[10px] leading-tight text-slate-400">voting closed</span>
      ) : null}
      {state.message && !state.ok ? (
        <span className="text-center text-[10px] leading-tight text-red-500">{state.message}</span>
      ) : null}
    </div>
  );
}
