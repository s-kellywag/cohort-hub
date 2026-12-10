// How topic nominations work, shown as a collapsible reference at the top of
// the Topics page. Generic text: edit it to match your own group's process.
import { SITE } from "@/config/site";

const h3 = "mt-5 font-display text-[15px] font-semibold text-[#0E151B]";
const p = "mt-2 text-sm leading-relaxed text-[#3A4147]";
const ul = "mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[#3A4147]";

export function RepsGuide() {
  return (
    <details className="group rounded-2xl border border-[#E5E9EB] bg-white">
      <summary className="flex cursor-pointer select-none items-center justify-between gap-3 p-5 [&::-webkit-details-marker]:hidden">
        <span className="font-display font-semibold text-[#0E151B]">
          📋 How topics and votes work
        </span>
        <span className="text-sm text-[#9AA2A6] transition-transform group-open:rotate-90">▸</span>
      </summary>

      <div className="border-t border-[#EEF1F2] px-5 pb-6 pt-4">
        <h3 className={h3}>1. Raise a topic</h3>
        <p className={p}>
          Anyone in {SITE.cohortName} can raise a topic: something the class wants changed, asked or
          fixed. Topics are pseudonymous. Classmates see the topic, never who raised it.
        </p>

        <h3 className={h3}>2. Vote</h3>
        <ul className={ul}>
          <li>Each topic has its own vote: Yes, Abstain or No. Change your vote while voting is open.</li>
          <li>Totals are visible to everyone. Individual votes are private, even from admins.</li>
          <li>Comments are shown without names, so the discussion stays about the idea.</li>
        </ul>

        <h3 className={h3}>3. What the class reps do with it</h3>
        <ul className={ul}>
          <li>Reps take the most supported topics to their regular meeting with the program office.</li>
          <li>Each topic moves through Raised, Under discussion, Taken to admin and Resolved.</li>
          <li>When a topic is resolved, everyone who voted on it gets a notification with the outcome.</li>
        </ul>

        <h3 className={h3}>4. What this is not</h3>
        <p className={p}>
          This page does not replace your school&apos;s official feedback channels. Individual grades,
          attendance and personal matters go to the program office directly.
        </p>
      </div>
    </details>
  );
}
