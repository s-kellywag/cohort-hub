import type { SurveyPhase } from "@/lib/surveys";

// Shared admin-survey styling (matches the existing admin console).
export const inputCls =
  "w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";
export const smallInputCls =
  "rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-xs text-[#0E151B] outline-none focus:border-[#023069]";
export const primaryBtn =
  "rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]";
export const smallBtn =
  "rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1] disabled:opacity-40";
export const dangerBtn =
  "rounded-md border border-[#E9C9C4] px-2 py-1 text-xs font-semibold text-[#C0392B] hover:bg-[#FBEEEC]";

/** ?error= / ?saved= feedback after a server action redirect. */
export function Flash({ error, saved }: { error?: string; saved?: string }) {
  if (error) {
    return (
      <p role="alert" className="rounded-xl border border-[#E9C9C4] bg-[#FDF6F5] px-4 py-3 text-sm text-[#C0392B]">
        {error}
      </p>
    );
  }
  if (saved) {
    return (
      <p aria-live="polite" className="rounded-xl border border-[#CFDFE6] bg-[#E7EDF1] px-4 py-3 text-sm text-[#02214A]">
        {saved}
      </p>
    );
  }
  return null;
}

export function PhaseBadge({ phase }: { phase: SurveyPhase }) {
  const styles: Record<SurveyPhase, string> = {
    draft: "bg-[#F1F3F4] text-[#5A656B]",
    open: "bg-[#E7EDF1] text-[#023069]",
    closed: "bg-[#F3EEF8] text-[#6B4F96]",
  };
  const label: Record<SurveyPhase, string> = { draft: "Draft", open: "Open", closed: "Closed" };
  return (
    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide ${styles[phase]}`}>
      {label[phase]}
    </span>
  );
}

export function one(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v;
}
