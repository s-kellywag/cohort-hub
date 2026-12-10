"use client";

import { useActionState, useMemo, useState } from "react";
import { updateMySchedulingProfile, type ProfileState } from "./actions";

const initial: ProfileState = {};

/** All IANA timezones the browser knows, with a sensible fallback. */
function supportedTimeZones(): string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
  if (typeof intl.supportedValuesOf === "function") {
    try {
      return intl.supportedValuesOf("timeZone");
    } catch {
      /* fall through */
    }
  }
  return ["UTC", "Europe/Paris", "Europe/London", "America/New_York", "Asia/Singapore"];
}

function browserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "";
  } catch {
    return "";
  }
}

export function SchedulingProfileForm({
  timezone,
  homeCity,
  workStart,
  workEnd,
}: {
  timezone: string | null;
  homeCity: string | null;
  workStart: number | null;
  workEnd: number | null;
}) {
  const [state, action, pending] = useActionState(updateMySchedulingProfile, initial);
  const zones = useMemo(() => supportedTimeZones(), []);
  const [tz, setTz] = useState(timezone ?? "");

  // After a successful save the page revalidates and streams the new `timezone`
  // prop down. Re-sync the controlled select to it (React's "adjust state when a
  // prop changes during render" pattern) so the saved value stays visible
  // instead of falling back to "not set" for the user to re-verify.
  const [syncedTz, setSyncedTz] = useState(timezone);
  if (timezone !== syncedTz) {
    setSyncedTz(timezone);
    setTz(timezone ?? "");
  }

  // Guarantee the current value is always a selectable option, even if this
  // runtime's timezone list doesn't include it (e.g. the SSR fallback list) —
  // otherwise the select would render as "not set" despite holding a value.
  const zoneOptions = tz && !zones.includes(tz) ? [tz, ...zones] : zones;

  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <label htmlFor="timezone" className="text-sm font-medium text-[#1E262C]">
          Your timezone
        </label>
        <div className="flex gap-2">
          <select
            id="timezone"
            name="timezone"
            value={tz}
            onChange={(e) => setTz(e.target.value)}
            className="flex-1 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          >
            <option value="">— not set —</option>
            {zoneOptions.map((z) => (
              <option key={z} value={z}>
                {z.replace(/_/g, " ")}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setTz(browserTimeZone())}
            className="shrink-0 rounded-lg border border-[#D6DBDE] px-3 py-2 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
          >
            Detect
          </button>
        </div>
        <p className="text-xs text-[#9AA2A6]">
          Used to show your local time to teammates on the meeting scheduler.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="home_city" className="text-sm font-medium text-[#1E262C]">
          Based in <span className="font-normal text-[#9AA2A6]">(optional)</span>
        </label>
        <input
          id="home_city"
          name="home_city"
          type="text"
          defaultValue={homeCity ?? ""}
          placeholder="e.g. Singapore"
          className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="text-sm font-medium text-[#1E262C]">
          Usual working hours <span className="font-normal text-[#9AA2A6]">(optional)</span>
        </legend>
        <div className="flex items-center gap-2 text-sm text-[#5A656B]">
          <input
            name="work_start"
            type="number"
            min={0}
            max={24}
            defaultValue={workStart ?? ""}
            placeholder="9"
            aria-label="Working hours start (0–24)"
            className="w-20 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <span>to</span>
          <input
            name="work_end"
            type="number"
            min={0}
            max={24}
            defaultValue={workEnd ?? ""}
            placeholder="18"
            aria-label="Working hours end (0–24)"
            className="w-20 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <span className="text-xs text-[#9AA2A6]">(24-hour, your local time)</span>
        </div>
        <p className="text-xs text-[#9AA2A6]">
          Shades your &ldquo;available&rdquo; hours on the scheduler so teammates can find a good slot.
        </p>
      </fieldset>

      {state.message ? (
        <p
          aria-live="polite"
          className={`text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save"}
      </button>
    </form>
  );
}
