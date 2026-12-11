"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { isValidWhatsapp } from "@/lib/whatsapp";
import { parseWhatsappScope } from "@/lib/cohort-scope";
import { getCohorts } from "@/lib/cohorts-server";
import { parseSchedulingProfile } from "./scheduling-profile";

const NameSchema = z
  .string()
  .trim()
  .min(2, { error: "Name must be at least 2 characters." })
  .max(80, { error: "That name is too long." });

export type ProfileState = { ok?: boolean; message?: string };

/** Set the signed-in member's display name (shown to classmates for coordination). */
export async function updateMyName(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const member = await requireMember();
  const parsed = NameSchema.safeParse(formData.get("name"));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("members")
    .update({ name: parsed.data })
    .eq("id", member.id);

  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/profile");
  revalidatePath("/dashboard");
  return { ok: true, message: "Saved." };
}

const LmsUrlSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /^https?:\/\/.+/i.test(v), {
    error: "Enter a valid https:// calendar feed URL (or leave blank to clear).",
  });

/** Set the member's personal LMS calendar feed (cohort is split into groups). */
export async function updateMyLmsUrl(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const member = await requireMember();
  const parsed = LmsUrlSchema.safeParse(formData.get("lms_ics_url") ?? "");
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("members")
    .update({ lms_ics_url: parsed.data || null })
    .eq("id", member.id);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/profile");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  return { ok: true, message: parsed.data ? "LMS feed saved." : "LMS feed cleared." };
}

/** Set the member's optional personal WhatsApp number (shown next to their trip stay). */
export async function updateMyWhatsapp(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const member = await requireMember();
  const raw = String(formData.get("whatsapp") ?? "").trim();

  if (raw && !isValidWhatsapp(raw)) {
    return {
      ok: false,
      message:
        "Enter a valid WhatsApp number with country code (e.g. +1 555 0100), or leave blank to clear.",
    };
  }

  // Who may see the number: own cohort, all cohorts, or the chosen ones.
  const cohorts = await getCohorts();
  const { scope, cohorts: chosen } = parseWhatsappScope(
    formData.get("whatsapp_scope"),
    formData.getAll("whatsapp_cohort"),
    member.cohort_id,
    cohorts.map((c) => c.id),
  );

  const supabase = await createClient();
  const { error } = await supabase
    .from("members")
    .update({ whatsapp: raw || null, whatsapp_scope: scope, whatsapp_cohorts: chosen })
    .eq("id", member.id);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/profile");
  revalidatePath("/residentials");
  return { ok: true, message: raw ? "WhatsApp number saved." : "WhatsApp number cleared." };
}

/** Regenerate the member's private calendar-subscribe token (revokes the old link). */
export async function resetCalendarToken(): Promise<void> {
  const member = await requireMember();
  const token = (crypto.randomUUID() + crypto.randomUUID()).replace(/-/g, "");
  const supabase = await createClient();
  await supabase.from("members").update({ calendar_token: token }).eq("id", member.id);
  revalidatePath("/profile");
}

/**
 * Set the member's scheduling profile: timezone (IANA), optional home-city
 * label, and optional usual working-hours window. Used by the meeting
 * scheduling helper to show teammates' local times.
 */
export async function updateMySchedulingProfile(
  _prev: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const member = await requireMember();
  const parsed = parseSchedulingProfile({
    timezone: String(formData.get("timezone") ?? ""),
    home_city: String(formData.get("home_city") ?? ""),
    work_start: String(formData.get("work_start") ?? ""),
    work_end: String(formData.get("work_end") ?? ""),
  });
  if (!parsed.ok) return { ok: false, message: parsed.message };

  const supabase = await createClient();
  const { error } = await supabase
    .from("members")
    .update(parsed.value)
    .eq("id", member.id);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/profile");
  revalidatePath("/scheduling");
  return { ok: true, message: "Scheduling profile saved." };
}
