"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { isValidWhatsapp } from "@/lib/whatsapp";

const CreateEventSchema = z.object({
  title: z.string().trim().min(2, { error: "Give the event a title." }).max(140),
  description: z.string().trim().max(2000).optional(),
  location: z.string().trim().max(200).optional(),
  starts_at: z.string().min(1, { error: "Pick a start date & time." }),
  ends_at: z.string().optional(),
  is_virtual: z.boolean().optional(),
  whatsapp: z.string().trim().max(40).optional(),
});

export type EventFormState = { ok?: boolean; message?: string };

/** Create a cohort social event (any member). */
export async function createEvent(
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  const member = await requireMember();

  const parsed = CreateEventSchema.safeParse({
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    location: formData.get("location") || undefined,
    starts_at: formData.get("starts_at"),
    ends_at: formData.get("ends_at") || undefined,
    is_virtual: formData.get("is_virtual") === "on",
    whatsapp: formData.get("whatsapp") || undefined,
  });

  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const { title, description, location, starts_at, ends_at, is_virtual, whatsapp } = parsed.data;
  if (whatsapp && !isValidWhatsapp(whatsapp)) {
    return { ok: false, message: "Enter a valid WhatsApp number (with country code), or leave it blank." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("events").insert({
    title,
    description: description ?? null,
    location: location ?? null,
    starts_at: new Date(starts_at).toISOString(),
    ends_at: ends_at ? new Date(ends_at).toISOString() : null,
    is_virtual: Boolean(is_virtual),
    whatsapp: whatsapp || null,
    created_by: member.id,
  });

  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/events");
  revalidatePath("/calendar");
  return { ok: true, message: "Event created." };
}

const UpdateEventSchema = CreateEventSchema.extend({
  id: z.string().uuid(),
});

/**
 * Edit a social event. Only the creator or an admin may — enforced by RLS (the
 * update simply affects 0 rows for anyone else, which we surface as a message).
 */
export async function updateEvent(
  _prev: EventFormState,
  formData: FormData,
): Promise<EventFormState> {
  await requireMember();

  const parsed = UpdateEventSchema.safeParse({
    id: formData.get("id"),
    title: formData.get("title"),
    description: formData.get("description") || undefined,
    location: formData.get("location") || undefined,
    starts_at: formData.get("starts_at"),
    ends_at: formData.get("ends_at") || undefined,
    is_virtual: formData.get("is_virtual") === "on",
    whatsapp: formData.get("whatsapp") || undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { id, title, description, location, starts_at, ends_at, is_virtual, whatsapp } = parsed.data;
  if (whatsapp && !isValidWhatsapp(whatsapp)) {
    return { ok: false, message: "Enter a valid WhatsApp number (with country code), or leave it blank." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("events")
    .update({
      title,
      description: description ?? null,
      location: location ?? null,
      starts_at: new Date(starts_at).toISOString(),
      ends_at: ends_at ? new Date(ends_at).toISOString() : null,
      is_virtual: Boolean(is_virtual),
      whatsapp: whatsapp || null,
    })
    .eq("id", id)
    .select("id"); // empty if RLS blocked it (not creator/admin)
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  if (!data || data.length === 0) {
    return { ok: false, message: "You can only edit events you created." };
  }

  revalidatePath("/events");
  revalidatePath("/calendar");
  return { ok: true, message: "Event updated." };
}

/** One-click RSVP toggle for "going". Clicking again cancels. */
export async function toggleGoing(formData: FormData): Promise<void> {
  const member = await requireMember();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) return;

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("rsvps")
    .select("id, status")
    .eq("subject_type", "event")
    .eq("subject_id", eventId)
    .eq("member_id", member.id)
    .maybeSingle();

  if (existing && existing.status === "going") {
    await supabase.from("rsvps").delete().eq("id", existing.id);
  } else if (existing) {
    await supabase.from("rsvps").update({ status: "going" }).eq("id", existing.id);
  } else {
    await supabase.from("rsvps").insert({
      subject_type: "event",
      subject_id: eventId,
      member_id: member.id,
      status: "going",
    });
  }

  revalidatePath("/events");
}

/** Delete an event (creator or admin only — enforced by RLS too). */
export async function deleteEvent(formData: FormData): Promise<void> {
  await requireMember();
  const eventId = String(formData.get("eventId") ?? "");
  if (!eventId) return;

  const supabase = await createClient();
  await supabase.from("events").delete().eq("id", eventId);
  revalidatePath("/events");
  revalidatePath("/calendar");
}
