import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { PromptBlock } from "./PromptBlock";

export const metadata = { title: "Build a feature" };

// The prompt classmates run against their prototype. Kept in sync with
// the prompt block below.
const HANDOFF_PROMPT = `You built a prototype and it's here in your current workspace/session — the
source, styles, sample data, and any README are available to you right now. (If
you can't actually see the prototype files, stop and ask me to point you at them
before doing anything else.)

I'm handing this prototype to another team that will REBUILD the feature inside
their own existing app (Next.js + Supabase, with their own routing, styling,
database, and auth). They will NOT run or copy the code — they need to
understand intent, behavior, and data so they can reimplement it their way.

Do two things:

A) Read the whole prototype and write a single self-contained file HANDOFF.md
at the project root with the sections below. Be concrete and specific; prefer
exact values over vague description. Where something is only a prototype
artifact (fake data, a hack to work around the preview host, decorative-only
animation), say so explicitly under "Prototype artifacts — do not reproduce."

# HANDOFF: <feature name>

## 1. What this is
- One paragraph: what the feature does and who it's for.
- Is this a NET-NEW feature, or a RESTYLE / EXTENSION of an existing screen?

## 2. User-facing behavior
- Step through what the user sees and does, screen by screen / state by state.
- List every interactive element and what it does (buttons, toggles, forms,
  filters, sorts). Note empty states, loading states, success/error states.
- Note anything role-specific (e.g. admin-only controls vs regular members).

## 3. Data
- The entities/objects the feature reads and writes.
- For each: its fields (name + type), and — importantly — WHO OWNS a row and
  WHO SHOULD BE ABLE TO READ IT (just the author? all members? admins only?).
- Relationships between entities. Which fields are user-input vs derived.
- Where your prototype's data currently comes from (mock/in-memory/hardcoded).
- IF the prototype is backed by an external datastore (Notion, Airtable, Google
  Sheets, Firebase, etc.): document its full schema — every field/property with
  its type, every relation, and any rollup/formula fields (give the formula).
  Say which fields hold real people's names/emails. Then EXPORT the content into
  the bundle (for Notion use "Export → Markdown & CSV"; for Sheets/Airtable a
  CSV) and note whether each table's rows are throwaway samples or real content
  that should ship. Do NOT assume the hub will keep reading from that datastore.

## 4. Logic worth preserving
- Any non-trivial computation, validation, parsing, formatting, sorting, or
  state-transition rules (e.g. "one vote per member per cycle", time-of-day
  greeting thresholds, date math). Give the exact rule, not just its name.

## 5. Visual / design spec (if the look matters)
- Design tokens: exact colors (hex), typography (families, sizes, weights),
  spacing, radii, shadows. A table is ideal.
- Layout structure per screen; component inventory; key micro-interactions.
- Fonts/icons/assets used and where they come from.

## 6. External dependencies & integrations
- Any third-party libraries, APIs, or services the feature relies on, and what
  each is used for. Flag anything that would need a network integration.

## 7. Prototype artifacts — do NOT reproduce
- Fake/sample data, host-specific workarounds, decorative-only motion, anything
  that exists only to make the standalone prototype run.

## 8. Open questions for the hub team
- Decisions you couldn't make that they'll need to (privacy defaults, edge
  cases, what happens on conflict, etc.).

Keep it tight and factual. Include small code/value excerpts where an exact
number or rule matters. Do not tell them how to fit it into their framework —
that's their job; just give them what the feature IS.

B) Package the handoff. Make sure HANDOFF.md is at the project root, then
create a zip of the prototype folder with HANDOFF.md at its root, excluding
throwaway/heavy files (node_modules, .git, dist/build, lockfiles, .env* and
anything with secrets). If you can run shell commands, produce the zip and
tell me its path. If you can't, list exactly which files/folders to include and
which to exclude so I can zip it myself.`;

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#E7EDF1] text-xs font-bold text-[#023069]">
        {n}
      </span>
      <div>
        <p className="font-semibold text-[#0E151B]">{title}</p>
        <p className="text-sm text-[#5A656B]">{children}</p>
      </div>
    </li>
  );
}

export default async function ContributePage() {
  await requirePageEnabled("/contribute");

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          Build a feature 🚀
        </h1>
        <p className="mt-2 text-[#5A656B]">
          Got an idea for a feature? You don&apos;t need to know how the hub is built.
          Prototype it however you like — a sketch, a Figma, a little React app, a
          v0/Lovable/Claude export — and hand it over. We rebuild it properly inside the
          hub (our routing, login, database rules and design), so your rough version
          becomes a real, secure feature for the whole cohort.
        </p>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#5A656B]">
          How it works
        </h2>
        <ol className="flex flex-col gap-4 rounded-2xl border border-[#E5E9EB] bg-white p-6">
          <Step n={1} title="Prototype it anywhere">
            Build a rough version in whatever tool is handy. Don&apos;t worry about
            matching the hub — we don&apos;t copy your code, we recreate the idea.
          </Step>
          <Step n={2} title="Run the handoff prompt">
            In the same tool/session that built your prototype, paste the prompt below.
            It writes a single <code>HANDOFF.md</code> describing what your feature does,
            how it behaves, and what data it needs — and zips it up with your prototype.
          </Step>
          <Step n={3} title="Send us the zip">
            Send that zip to a class rep or the hub owner. That&apos;s the whole handoff —
            no need to explain the code.
          </Step>
          <Step n={4} title="We rebuild it, hidden">
            We reimplement it in the hub behind an off switch, with proper database
            security, and preview it privately first.
          </Step>
          <Step n={5} title="We switch it on">
            Once it&apos;s solid, an admin flips it on and the whole cohort has it.
          </Step>
        </ol>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#5A656B]">
          The handoff prompt
        </h2>
        <p className="mb-3 text-sm text-[#5A656B]">
          Copy this and run it in the tool that has your prototype files. If it can&apos;t
          make a zip, it&apos;ll tell you exactly what to include so you can zip it yourself.
        </p>
        <PromptBlock prompt={HANDOFF_PROMPT} />
      </section>

      <section className="rounded-2xl border border-[#FDE68A] bg-[#FFFBEB] p-5 text-sm text-[#78716C]">
        <p className="font-semibold text-[#92400E]">A few tips</p>
        <ul className="mt-2 flex list-disc flex-col gap-1 pl-5">
          <li>Anything is fine as a starting point — a screenshot and a description count.</li>
          <li>Be clear about <strong>who should see what</strong> (just you? all members? admins only?) — that shapes how we secure it.</li>
          <li>Flag anything that&apos;s throwaway (fake data, placeholder text) so we don&apos;t ship it.</li>
        </ul>
      </section>

      <section className="flex flex-wrap gap-3">
        <Link
          href="/feedback"
          className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
        >
          Have an idea but no prototype? Tell us
        </Link>
      </section>
    </div>
  );
}
