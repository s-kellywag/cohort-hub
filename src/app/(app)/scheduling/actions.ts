"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";

export type GroupWhatsappState = { ok?: boolean; message?: string };

/**
 * Set a working group's WhatsApp invite link. Any member of the group (or an
 * admin) may do this — RLS + the guard_group_update trigger enforce that a
 * non-admin can only touch this one field on a group they belong to.
 */
export async function updateGroupWhatsapp(
  _prev: GroupWhatsappState,
  formData: FormData,
): Promise<GroupWhatsappState> {
  await requireMember();
  const groupId = String(formData.get("group_id") ?? "");
  const raw = String(formData.get("whatsapp_url") ?? "").trim();
  if (!groupId) return { ok: false, message: "Missing group." };
  if (raw && !/^https?:\/\//i.test(raw)) {
    return { ok: false, message: "Enter a valid https:// link, or leave blank to clear." };
  }

  const supabase = await createClient();
  const { error } = await supabase
    .from("groups")
    .update({ whatsapp_url: raw || null })
    .eq("id", groupId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/scheduling");
  return { ok: true, message: raw ? "WhatsApp link saved." : "WhatsApp link cleared." };
}
