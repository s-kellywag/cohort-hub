import { requireMember } from "@/lib/auth";
import { publicEnv } from "@/lib/env";
import { NameForm } from "./NameForm";
import { LmsFeedForm } from "./LmsFeedForm";
import { WhatsappForm } from "./WhatsappForm";
import { SchedulingProfileForm } from "./SchedulingProfileForm";
import { CalendarSubscribe } from "./CalendarSubscribe";

export const metadata = { title: "Profile" };

export default async function ProfilePage() {
  const member = await requireMember();
  const subscribeUrl = `${publicEnv.siteUrl}/api/calendar/${member.calendar_token}`;

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Your profile</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          We keep only what&apos;s needed to sign in and coordinate — richer
          profiles live in your school&apos;s own directory.
        </p>
      </div>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <NameForm currentName={member.name} />
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-3 font-display font-semibold text-[#0E151B]">LMS calendar</h2>
        <LmsFeedForm current={member.lms_ics_url} />
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-3 font-display font-semibold text-[#0E151B]">WhatsApp contact</h2>
        <WhatsappForm current={member.whatsapp} />
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-1 font-display font-semibold text-[#0E151B]">Scheduling profile</h2>
        <p className="mb-3 text-xs text-[#9AA2A6]">
          Powers the meeting scheduler — helps your working groups find times that
          work across timezones.
        </p>
        <SchedulingProfileForm
          timezone={member.timezone}
          homeCity={member.home_city}
          workStart={member.work_start}
          workEnd={member.work_end}
        />
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
        <h2 className="mb-3 font-display font-semibold text-[#0E151B]">
          Sync cohort events to your calendar
        </h2>
        <CalendarSubscribe url={subscribeUrl} />
      </section>

      <section className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#5A656B]">
        <p>
          <span className="text-[#9AA2A6]">Email:</span> {member.email}
        </p>
        <p className="mt-1">
          <span className="text-[#9AA2A6]">Role:</span> {member.role}
        </p>
      </section>
    </div>
  );
}
