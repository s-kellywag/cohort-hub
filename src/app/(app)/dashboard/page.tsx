import Link from "next/link";
import { requireMember } from "@/lib/auth";
import {
  getEffectiveLmsIcsUrl,
  getResidentials,
  getThisWeekLmsEvents,
  getUpcomingKeyDates,
} from "@/lib/calendar";
import { getAnnouncements } from "@/lib/announcements";
import { getTopicsFeed, getTopicVoteBreakdown, getUnreadCount } from "@/lib/topics";
import { getLmsConfig } from "@/lib/config";
import { getSurveyBanners } from "@/lib/surveys-server";
import { Globe } from "@/components/Globe";
import { SITE } from "@/config/site";
import { HeroGreeting } from "./HeroGreeting";
import { DismissibleHint } from "../DismissibleHint";

const CITIES = [
  "Singapore", "London", "São Paulo", "Mumbai", "Dubai", "Lagos",
  "Tokyo", "Paris", "New York", "Nairobi", "Sydney", "Seoul",
];

export default async function DashboardPage() {
  const member = await requireMember();
  const firstName = member.name?.split(" ")[0] ?? member.email.split("@")[0];

  const lmsIcsUrl = await getEffectiveLmsIcsUrl(member.lms_ics_url);
  const [keyDates, weekEvents, residentials, lms, announcements, topicFeed, voteBreakdown, unread, surveyBanners] =
    await Promise.all([
      getUpcomingKeyDates(3),
      getThisWeekLmsEvents(lmsIcsUrl),
      getResidentials(),
      getLmsConfig(),
      getAnnouncements(3),
      getTopicsFeed(),
      getTopicVoteBreakdown(),
      getUnreadCount(),
      getSurveyBanners(member),
    ]);
  const hasOwnFeed = Boolean(member.lms_ics_url && member.lms_ics_url.trim());

  const topTopics = topicFeed
    .filter((t) => t.status !== "Resolved")
    .map((t) => ({
      id: t.id,
      title: t.title,
      votes: t.vote_count,
      breakdown: voteBreakdown.get(t.id) ?? {},
    }))
    .sort((a, b) => b.votes - a.votes)
    .slice(0, 4);

  const now = new Date();
  const nextResidential = residentials.find(
    (r) => new Date(`${r.end_date}T23:59:59`) >= now,
  );
  const nextSession = weekEvents[0]
    ? `${shortDay(weekEvents[0].start)} · ${weekEvents[0].title}`
    : null;

  return (
    <div className="flex flex-col gap-[18px]">
      {/* Passport hero */}
      <section
        className="relative overflow-hidden rounded-[20px] px-7 py-9 text-white sm:px-10"
        style={{ background: "linear-gradient(115deg,#02214A 0%,#023069 62%,#063B7B 100%)" }}
      >
        <div
          className="pointer-events-none absolute"
          style={{ right: -40, top: -70, width: 300, height: 300, opacity: 0.14, animation: "spin360 120s linear infinite" }}
        >
          <Globe stroke="#ffffff" strokeWidth={1} />
        </div>

        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div>
            <div className="mb-3.5 flex items-center gap-2.5">
              <span className="rounded-md bg-[#E8B475] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-[#061E30]">
                {SITE.cohortName}
              </span>
              {nextSession ? (
                <span className="text-xs font-semibold text-white/80">Next session · {nextSession}</span>
              ) : null}
            </div>
            <h1 className="font-display text-[34px] font-semibold leading-none sm:text-[40px]">
              <HeroGreeting firstName={firstName} />
            </h1>
            <p className="mt-2 text-[15px] text-white/80">Here&apos;s what&apos;s coming up across the cohort.</p>
          </div>
          <div className="flex gap-3">
            <Link
              href="/calendar"
              className="flex h-[46px] items-center rounded-[11px] border-[1.5px] border-white/40 px-5 text-sm font-semibold text-white hover:bg-white/10"
            >
              Full calendar
            </Link>
            {lms.link ? (
              <Link
                href={lms.link}
                target="_blank"
                rel="noopener noreferrer"
                className="flex h-[46px] items-center rounded-[11px] bg-white px-5 text-sm font-bold text-[#023069] hover:bg-white/90"
              >
                Open LMS ↗
              </Link>
            ) : null}
          </div>
        </div>

        {/* live pills */}
        <div className="relative mt-6 flex flex-wrap gap-2.5">
          <Link
            href="/notifications"
            className="flex items-center gap-2 rounded-[11px] bg-[#E8B475] px-[18px] py-[11px] text-[13px] font-semibold text-[#3A2A12]"
          >
            <span className="h-[7px] w-[7px] rounded-full bg-[#3A2A12]" />
            {unread > 0 ? `${unread} new notification${unread === 1 ? "" : "s"}` : "Notifications"}
          </Link>
          <span className="flex items-center gap-2 rounded-[11px] border border-white/20 bg-white/10 px-[18px] py-[11px] text-[13px] font-medium text-white">
            <span className="h-[7px] w-[7px] rounded-full bg-[#9FC1D9]" />
            {weekEvents.length} session{weekEvents.length === 1 ? "" : "s"} this week
          </span>
        </div>
      </section>

      {/* Open surveys this member hasn't answered (shown until they respond) */}
      {surveyBanners.map((b) => (
        <Link
          key={b.surveyId}
          href={`/surveys/${b.surveyId}`}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-[14px] border px-5 py-4 text-sm ${
            b.tone === "closing"
              ? "border-[#F0E3C4] bg-[#FFF9EC] text-[#7A5B12] hover:bg-[#FFF3DA]"
              : "border-[#CFDFE6] bg-[#E7EDF1] text-[#02214A] hover:bg-[#DFE8EE]"
          }`}
        >
          <span className="font-semibold">📝 {b.text}</span>
          <span className="shrink-0 font-semibold">Answer now →</span>
        </Link>
      ))}

      {/* Make it yours — personalization nudge (hidden once name + LMS feed are set) */}
      {!member.name || !hasOwnFeed ? (
        <DismissibleHint
          storageKey="dashboard-make-it-yours"
          className="rounded-[14px] border border-[#CFDFE6] bg-[#E7EDF1] px-5 py-4 text-sm text-[#02214A]"
        >
          <p className="font-display text-[15px] font-semibold">✨ Make it yours</p>
          <p className="mt-1 leading-relaxed text-[#1E2F3A]">
            Head to your{" "}
            <Link href="/profile" className="font-semibold underline hover:text-[#023069]">
              Profile
            </Link>{" "}
            to update your display name{member.name ? " ✓" : ""}, add your personal LMS
            calendar feed{hasOwnFeed ? " ✓" : ""}, and grab a private subscribe link to
            sync cohort events to Apple, Outlook, or Google Calendar.
          </p>
        </DismissibleHint>
      ) : null}

      {/* Latest announcement — prominent (residential is a while away) */}
      {announcements.length > 0 ? (
        <Link
          href="/announcements"
          className="block rounded-[14px] border border-[#CFDFE6] bg-[#E7EDF1] p-5 hover:bg-[#DFE8EE]"
        >
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#023069]">📣 Latest announcement</p>
          <p className="mt-1 font-display text-lg font-semibold text-[#0E151B]">{announcements[0].title}</p>
          <p className="mt-0.5 line-clamp-2 text-sm text-[#3A4752]">{announcements[0].body}</p>
          <p className="mt-1 text-xs text-[#7E8E94]">
            {new Date(announcements[0].created_at).toLocaleDateString()}
          </p>
        </Link>
      ) : null}

      {/* Topics */}
      {topTopics.length > 0 ? (
        <div className="overflow-hidden rounded-[16px] border border-[#E5E9EB] bg-white">
          <div className="h-[5px]" style={{ background: "linear-gradient(90deg,#023069,#063B7B)" }} />
          <div className="p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-xl font-semibold text-[#0E151B]">📮 Topics for the reps</h2>
              <span className="text-[13px] font-medium text-[#023069]">Vote on what matters to you</span>
            </div>
            {topTopics.map((t) => {
              const chips = Object.entries(t.breakdown).filter(([, n]) => n > 0);
              return (
                <div key={t.id} className="flex items-center justify-between gap-3 border-t border-[#EEF1F2] py-[11px]">
                  <div className="min-w-0">
                    <Link href={`/topics/${t.id}`} className="text-[15px] text-[#1E262C] hover:underline">
                      {t.title}
                    </Link>
                    {chips.length > 0 ? (
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {chips.map(([choice, n]) => (
                          <span
                            key={choice}
                            className="rounded-full bg-[#EEF2F4] px-2 py-0.5 text-[11px] font-medium text-[#3A4752]"
                          >
                            {choice} {n}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                  <span className="flex-none inline-flex items-center gap-1.5 rounded-full bg-[#E7EDF1] px-3 py-1.5 text-[13px] font-bold text-[#023069]">
                    🗳 {t.votes}
                  </span>
                </div>
              );
            })}
            <Link
              href="/topics"
              className="mt-4 inline-block rounded-[10px] bg-[#023069] px-[18px] py-2.5 text-sm font-semibold text-white hover:bg-[#02214A]"
            >
              View all topics →
            </Link>
          </div>
        </div>
      ) : null}

      {/* Announcements + This week */}
      <div className="grid gap-[18px] md:grid-cols-2">
        <div className="rounded-[16px] border border-[#E5E9EB] bg-white p-6">
          <div className="mb-3.5 flex items-center justify-between">
            <h2 className="font-display text-[19px] font-semibold text-[#0E151B]">📣 Announcements</h2>
            <Link href="/announcements" className="text-[13px] font-semibold text-[#023069]">See all →</Link>
          </div>
          {announcements.length <= 1 ? (
            <p className="text-sm text-[#9AA2A6]">
              {announcements.length === 0 ? "No announcements yet." : "No earlier announcements."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {announcements.slice(1, 3).map((a) => (
                <div key={a.id} className="rounded-[12px] border border-[#F0E3CE] bg-[#FBF6EE] px-4 py-3.5">
                  <div className="text-[15px] font-semibold text-[#1E262C]">{a.title}</div>
                  <div className="line-clamp-2 text-sm text-[#5A656B]">{a.body}</div>
                  <div className="mt-1 text-xs text-[#B79A6A]">{new Date(a.created_at).toLocaleDateString()}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-[16px] border border-[#E5E9EB] bg-white p-6">
          <h2 className="mb-3.5 font-display text-[19px] font-semibold text-[#0E151B]">📅 This week · LMS</h2>
          {weekEvents.length === 0 ? (
            <p className="text-sm text-[#9AA2A6]">
              {lmsIcsUrl ? "No LMS events this week." : "Add your LMS feed on your profile to see your schedule."}
            </p>
          ) : (
            <div>
              {weekEvents.slice(0, 4).map((e, i) => (
                <div
                  key={e.id}
                  className={`flex gap-3 py-3 ${i > 0 ? "border-t border-[#EEF1F2]" : ""}`}
                >
                  <div className="h-fit flex-none whitespace-nowrap rounded-[7px] bg-[#023069] px-2 py-[5px] text-[11px] font-bold text-white">
                    {shortDay(e.start).toUpperCase()}
                  </div>
                  <div className="text-[13px] leading-snug text-[#1E262C]">{e.title}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Next residential (moved below — none for a while) */}
      {nextResidential ? (
        <div className="rounded-[14px] border border-[#F0E3CE] bg-[#FBF6EE] p-5">
          <p className="text-[11px] font-bold uppercase tracking-wide text-[#B0792E]">Next trip</p>
          <p className="mt-1 font-display text-lg font-semibold text-[#3A2A12]">
            🏫 {nextResidential.name}
            {nextResidential.location ? ` · ${nextResidential.location}` : ""}
          </p>
          <p className="text-sm text-[#8A6A3A]">
            {formatRange(nextResidential.start_date, nextResidential.end_date)} · {daysUntil(nextResidential.start_date)}
          </p>
        </div>
      ) : null}

      {/* Next key dates */}
      <div className="rounded-[16px] border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-3.5 font-display text-[19px] font-semibold text-[#0E151B]">🗓️ Next key dates</h2>
        {keyDates.length === 0 ? (
          <p className="text-sm text-[#9AA2A6]">No upcoming key dates yet.</p>
        ) : (
          <ul className="space-y-2.5">
            {keyDates.map((d) => (
              <li key={d.id} className="flex items-start gap-3 text-sm">
                <span className="w-24 flex-none font-semibold text-[#023069]">{formatDate(d.date)}</span>
                <span className="text-[#1E262C]">
                  {d.is_residential ? "🏫 " : ""}{d.title}
                  {d.course ? <span className="text-[#9AA2A6]"> · {d.course}</span> : null}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Social CTA */}
      <Link
        href="/events"
        className="flex items-center justify-between overflow-hidden rounded-[16px] px-6 py-5"
        style={{ background: "linear-gradient(100deg,#E8B475,#E0A35A)" }}
      >
        <span className="font-display text-[18px] font-semibold text-[#3A2A12]">🎉 See cohort social events &amp; RSVP</span>
        <span className="text-[20px] text-[#3A2A12]">→</span>
      </Link>

      {/* Where we're from ticker */}
      <div className="flex items-stretch overflow-hidden rounded-[14px] border border-[#E5E9EB] bg-white">
        <div className="flex flex-none items-center gap-2 whitespace-nowrap bg-[#023069] px-5 text-[11px] font-bold uppercase tracking-[0.12em] text-white">
          <span className="h-[9px] w-[9px] flex-none rounded-full bg-[#9FC1D9]" /> Where we&apos;re from
        </div>
        <div
          className="relative flex flex-1 items-center overflow-hidden"
          style={{ maskImage: "linear-gradient(90deg,transparent,#000 4%,#000 93%,transparent)", WebkitMaskImage: "linear-gradient(90deg,transparent,#000 4%,#000 93%,transparent)" }}
        >
          <div className="inline-flex items-center py-3.5" style={{ animation: "ticker 40s linear infinite" }}>
            {[...CITIES, ...CITIES].map((c, i) => (
              <span key={i} className="flex items-center">
                <span className="whitespace-nowrap px-[18px] text-[13px] font-semibold text-[#2C343A]">{c}</span>
                <span className="h-[5px] w-[5px] flex-none rounded-full bg-[#023069] opacity-40" />
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

// --- formatting helpers ----------------------------------------------------

function shortDay(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short" });
}
function formatDate(dateStr: string): string {
  return new Date(`${dateStr}T00:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function formatRange(start: string, end: string): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}
function daysUntil(dateStr: string): string {
  const days = Math.ceil((new Date(`${dateStr}T00:00:00`).getTime() - Date.now()) / 86400000);
  if (days <= 0) return "in progress / now";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}
