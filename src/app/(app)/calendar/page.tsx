import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getCalendarEvents, getEffectiveLmsIcsUrl } from "@/lib/calendar";
import { getLmsConfig } from "@/lib/config";
import { getPageFlags } from "@/lib/flags";
import { isPageVisible } from "@/lib/pages";
import { CohortCalendar } from "./CohortCalendar";

export const metadata = { title: "Calendar" };

export default async function CalendarPage() {
  const member = await requireMember();

  // Generous window: 2 months back, 6 months forward.
  const now = new Date();
  const start = new Date(now);
  start.setMonth(start.getMonth() - 2);
  const end = new Date(now);
  end.setMonth(end.getMonth() + 6);

  const lmsIcsUrl = await getEffectiveLmsIcsUrl(member.lms_ics_url);
  const includeSurveys = isPageVisible("/surveys", member.role === "admin", await getPageFlags());
  const [events, lms] = await Promise.all([
    getCalendarEvents(start, end, lmsIcsUrl, { includeSurveys }),
    getLmsConfig(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Calendar</h1>
          <p className="mt-1 text-sm text-[#5A656B]">
            LMS academic dates, cohort social events, trips, and confirmed
            Expertise Exchange sessions.
          </p>
        </div>
        {lms.link ? (
          <Link
            href={lms.link}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
          >
            Open LMS ↗
          </Link>
        ) : null}
      </div>

      <CohortCalendar events={events} />

      {!lms.link ? (
        <p className="text-xs text-[#9AA2A6]">
          LMS link &amp; calendar feed not configured yet — an admin can add them
          on the Admin page.
        </p>
      ) : null}
    </div>
  );
}
