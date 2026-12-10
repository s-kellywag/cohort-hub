"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { isValidWhatsapp } from "@/lib/whatsapp";
import { parseHeadcountCap } from "./headcount";

const StaySchema = z.object({
  residential_id: z.string().uuid(),
  place: z.string().trim().min(2, { error: "Where are you staying?" }).max(160),
  check_in: z.string().optional(),
  check_out: z.string().optional(),
  open_to_share: z.boolean().optional(),
  notes: z.string().trim().max(500).optional(),
});

export type StayState = { ok?: boolean; message?: string };

/** Create or update the member's stay for a trip week (one per week). */
export async function postStay(
  _prev: StayState,
  formData: FormData,
): Promise<StayState> {
  const member = await requireMember();
  const parsed = StaySchema.safeParse({
    residential_id: formData.get("residential_id"),
    place: formData.get("place"),
    check_in: formData.get("check_in") || undefined,
    check_out: formData.get("check_out") || undefined,
    open_to_share: formData.get("open_to_share") === "on",
    notes: formData.get("notes") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase.from("stays").upsert(
    {
      residential_id: d.residential_id,
      member_id: member.id,
      place: d.place,
      check_in: d.check_in ?? null,
      check_out: d.check_out ?? null,
      open_to_share: Boolean(d.open_to_share),
      notes: d.notes ?? null,
    },
    { onConflict: "residential_id,member_id" },
  );
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath(`/residentials/${d.residential_id}`);
  return { ok: true, message: "Your stay is posted." };
}

export async function deleteStay(formData: FormData): Promise<void> {
  await requireMember();
  const id = String(formData.get("id") ?? "");
  const residentialId = String(formData.get("residential_id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("stays").delete().eq("id", id);
  revalidatePath(`/residentials/${residentialId}`);
}

const REventSchema = z.object({
  residential_id: z.string().uuid(),
  title: z.string().trim().min(2, { error: "Give the gathering a title." }).max(140),
  description: z.string().trim().max(1000).optional(),
  place: z.string().trim().max(200).optional(),
  starts_at: z.string().min(1, { error: "Pick a date & time." }),
  headcount_cap: z.string().optional(),
  whatsapp: z.string().trim().max(40).optional(),
});

export type REventState = { ok?: boolean; message?: string };

/** Propose an in-person gathering during a trip week. */
export async function createResidentialEvent(
  _prev: REventState,
  formData: FormData,
): Promise<REventState> {
  const member = await requireMember();
  const parsed = REventSchema.safeParse({
    residential_id: formData.get("residential_id"),
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    place: formData.get("place") || undefined,
    starts_at: formData.get("starts_at"),
    headcount_cap: formData.get("headcount_cap") || undefined,
    whatsapp: formData.get("whatsapp") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const d = parsed.data;
  const cap = parseHeadcountCap(d.headcount_cap);

  if (d.whatsapp && !isValidWhatsapp(d.whatsapp)) {
    return {
      ok: false,
      message: "Enter a valid WhatsApp number (with country code), or leave it blank.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("residential_events").insert({
    residential_id: d.residential_id,
    title: d.title,
    description: d.description ?? null,
    place: d.place ?? null,
    starts_at: new Date(d.starts_at).toISOString(),
    headcount_cap: cap,
    whatsapp: d.whatsapp ?? null,
    created_by: member.id,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath(`/residentials/${d.residential_id}`);
  return { ok: true, message: "Gathering posted." };
}

export async function deleteResidentialEvent(formData: FormData): Promise<void> {
  await requireMember();
  const id = String(formData.get("id") ?? "");
  const residentialId = String(formData.get("residential_id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("residential_events").delete().eq("id", id);
  revalidatePath(`/residentials/${residentialId}`);
}

/** One-click RSVP toggle for a trip gathering (respects headcount cap). */
export async function toggleResidentialGoing(formData: FormData): Promise<void> {
  const member = await requireMember();
  const eventId = String(formData.get("eventId") ?? "");
  const residentialId = String(formData.get("residential_id") ?? "");
  if (!eventId) return;

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("rsvps")
    .select("id, status")
    .eq("subject_type", "residential_event")
    .eq("subject_id", eventId)
    .eq("member_id", member.id)
    .maybeSingle();

  if (existing && existing.status === "going") {
    await supabase.from("rsvps").delete().eq("id", existing.id);
  } else if (!existing) {
    // Enforce the headcount cap (best-effort; UI also reflects it).
    const { data: ev } = await supabase
      .from("residential_events")
      .select("headcount_cap")
      .eq("id", eventId)
      .maybeSingle();
    if (ev?.headcount_cap) {
      const { count } = await supabase
        .from("rsvps")
        .select("id", { count: "exact", head: true })
        .eq("subject_type", "residential_event")
        .eq("subject_id", eventId)
        .eq("status", "going");
      if ((count ?? 0) >= ev.headcount_cap) {
        revalidatePath(`/residentials/${residentialId}`);
        return; // full — no spot added
      }
    }
    await supabase.from("rsvps").insert({
      subject_type: "residential_event",
      subject_id: eventId,
      member_id: member.id,
      status: "going",
    });
  } else {
    await supabase.from("rsvps").update({ status: "going" }).eq("id", existing.id);
  }

  revalidatePath(`/residentials/${residentialId}`);
}
