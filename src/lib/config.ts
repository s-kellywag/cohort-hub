import "server-only";

import { createAdminClient } from "@/lib/db/admin";
import { serverEnv } from "@/lib/env";
import { SITE } from "@/config/site";

/**
 * Read app config from the admin-editable `app_config` table, falling back to
 * environment variables. This is why routine LMS changes need no code edits
 * (brief §8).
 *
 * Uses the service-role client deliberately: `app_config` holds the tokenized
 * LMS ICS feed URL, which is admin-only at the RLS layer and must never be
 * exposed to members. Reading it here (server-side only) keeps the URL private —
 * members only ever receive parsed calendar events and the public LMS link.
 */
async function getConfigValue(key: string): Promise<string> {
  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", key)
      .maybeSingle();
    return (data?.value ?? "").trim();
  } catch {
    return "";
  }
}

export async function getLmsConfig(): Promise<{ link: string; icsUrl: string }> {
  const [link, icsUrl] = await Promise.all([
    getConfigValue("LMS_LINK"),
    getConfigValue("LMS_ICS_URL"),
  ]);
  return {
    link: link || serverEnv.lmsLinkFallback,
    icsUrl: icsUrl || serverEnv.lmsIcsUrlFallback,
  };
}

/** Group chat invite link (admin-editable; empty string if unset). */
export async function getWhatsappUrl(): Promise<string> {
  return getConfigValue("WHATSAPP_URL");
}

/** Timezone the class-switch deadline (and earlier-session anchor) is measured in. */
export const SWITCH_TZ: string = SITE.timeZone;

/**
 * The earlier (F1) session's local start time, used to compute the 24h switch
 * deadline. Admin-editable via app_config; defaults to 09:00.
 */
export async function getSwitchAnchor(): Promise<{ time: string; tz: string }> {
  const time = (await getConfigValue("SWITCH_EARLIER_START")) || "09:00";
  return { time, tz: SWITCH_TZ };
}
