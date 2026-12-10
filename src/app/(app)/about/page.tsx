import Link from "next/link";
import { requirePageEnabled } from "@/lib/flags";
import { getLmsConfig } from "@/lib/config";
import { SITE } from "@/config/site";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/email-domain";

export const metadata = { title: "About" };

function Card({
  icon,
  title,
  children,
}: {
  icon: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-[#E5E9EB] bg-white p-4">
      <div className="text-2xl">{icon}</div>
      <h3 className="mt-1 font-display font-semibold text-[#0E151B]">{title}</h3>
      <p className="mt-1 text-sm text-[#5A656B]">{children}</p>
    </div>
  );
}

export default async function AboutPage() {
  await requirePageEnabled("/about");
  const lms = await getLmsConfig();

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-8">
      <header>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">
          About {SITE.appName}
        </h1>
        <p className="mt-2 text-[#5A656B]">
          A private home base for {SITE.cohortName}: one place for key dates, the LMS
          calendar, trip coordination, social events, surveys, and the topics the
          class wants its reps to raise. Open only to verified classmates.
        </p>
      </header>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#5A656B]">
          What it does
        </h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <Card icon="📅" title="Dashboard and calendar">
            Your next key dates and this week&apos;s LMS schedule at a glance, plus
            a full calendar you can subscribe to from Outlook, Apple or Google.
          </Card>
          <Card icon="🧳" title="Trips">
            For each trip week: see who&apos;s staying where, who&apos;s open to
            sharing a room, and propose or RSVP to dinners and outings.
          </Card>
          <Card icon="🎉" title="Social events">
            A shared calendar of class events. Create one and RSVP in a click.
          </Card>
          <Card icon="🗳️" title="Topics and voting">
            Nominate topics for the reps, vote on what matters most, and follow
            each one through to its outcome.
          </Card>
          <Card icon="📝" title="Surveys">
            Short surveys from the admins, with results shared once they close.
          </Card>
          <Card icon="🎓" title="Expertise exchange">
            Classmates offer what they know; others sign up and vote on a time.
          </Card>
        </div>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#5A656B]">
          Security and privacy
        </h2>
        <ul className="flex flex-col gap-2 rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#1E262C]">
          <li>🔐 <strong>Members only.</strong> Passwordless sign-in with a one-time code, limited to an allowlist of <code>@{ALLOWED_EMAIL_DOMAIN}</code> addresses.</li>
          <li>🛡️ <strong>Enforced at the database.</strong> Row-level security means a leaked public key can&apos;t read class data without a real member session.</li>
          <li>🥸 <strong>Pseudonymous voice.</strong> Classmates never see who raised a topic or wrote a comment. Your own votes are private; only totals are shown.</li>
          <li>🗓️ <strong>Your calendars stay yours.</strong> Your personal LMS feed and your subscribe link are private to you and can be reset from your profile.</li>
          <li>👥 <strong>Two roles only.</strong> Members and admins. Admin powers are checked on the server, never just in the interface.</li>
        </ul>
      </section>

      <section>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-[#5A656B]">
          How it&apos;s built
        </h2>
        <div className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#1E262C]">
          <p className="font-mono text-xs text-[#5A656B]">
            Browser → Next.js → Supabase (Postgres, Auth, Storage)
          </p>
          <ul className="mt-3 grid gap-1 sm:grid-cols-2">
            <li>⚛️ <strong>Next.js</strong> (App Router, TypeScript)</li>
            <li>🟦 <strong>Supabase</strong>: database, auth and storage with row-level security</li>
            <li>✉️ <strong>Email</strong> sign-in codes</li>
            <li>📆 <strong>FullCalendar</strong> and ICS feeds (LMS in, class events out)</li>
            <li>🎨 <strong>Tailwind CSS</strong></li>
          </ul>
          <p className="mt-3 text-xs text-[#9AA2A6]">
            Standard, open tooling, so it&apos;s easy to hand over to the next class.
          </p>
        </div>
      </section>

      <section className="flex flex-wrap gap-3">
        {lms.link ? (
          <Link
            href={lms.link}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[10px] border border-[#D6DBDE] bg-white px-4 py-2 text-sm font-semibold text-[#023069] hover:bg-[#E7EDF1]"
          >
            Open the LMS ↗
          </Link>
        ) : null}
        <Link
          href="/feedback"
          className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
        >
          Send feedback
        </Link>
      </section>
    </div>
  );
}
