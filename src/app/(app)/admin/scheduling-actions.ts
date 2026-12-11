"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";

function revalidate() {
  revalidatePath("/admin");
  revalidatePath("/scheduling");
}

// --- Subjects --------------------------------------------------------------

const SubjectSchema = z.object({
  name: z.string().trim().min(2).max(140),
  code: z.string().trim().max(40).optional(),
});

export async function addSubject(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = SubjectSchema.safeParse({
    name: formData.get("name"),
    code: formData.get("code") || undefined,
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from("subjects").insert({
    name: parsed.data.name,
    code: parsed.data.code ?? null,
  });
  revalidate();
}

export async function deleteSubject(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("subjects").delete().eq("id", id);
  revalidate();
}

// --- Groups ----------------------------------------------------------------

const GroupSchema = z.object({ name: z.string().trim().min(2).max(140) });

export async function addGroup(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = GroupSchema.safeParse({ name: formData.get("name") });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from("groups").insert({ name: parsed.data.name });
  revalidate();
}

const GroupEditSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(2).max(140),
  whatsapp_url: z.union([z.literal(""), z.string().trim().url().max(500).regex(/^https:\/\//i)]),
});

/** Rename a group and set (or clear) its WhatsApp link. Members stay. */
export async function updateGroup(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = GroupEditSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    whatsapp_url: String(formData.get("whatsapp_url") ?? "").trim(),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .from("groups")
    .update({ name: parsed.data.name, whatsapp_url: parsed.data.whatsapp_url || null })
    .eq("id", parsed.data.id);
  revalidate();
}

export async function deleteGroup(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("groups").delete().eq("id", id);
  revalidate();
}

// --- Group membership ------------------------------------------------------

/** Add one or more members (multi-select) to a group. */
export async function addGroupMember(formData: FormData): Promise<void> {
  await requireAdmin();
  const group_id = String(formData.get("group_id") ?? "");
  const memberIds = formData
    .getAll("member_id")
    .map((v) => String(v))
    .filter((v) => z.string().uuid().safeParse(v).success);
  if (!group_id || memberIds.length === 0) return;
  const supabase = await createClient();
  // Ignore a duplicate (group_id, member_id) — the primary key dedupes.
  await supabase
    .from("group_members")
    .upsert(
      memberIds.map((member_id) => ({ group_id, member_id })),
      { onConflict: "group_id,member_id" },
    );
  revalidate();
}

export async function removeGroupMember(formData: FormData): Promise<void> {
  await requireAdmin();
  const group_id = String(formData.get("group_id") ?? "");
  const member_id = String(formData.get("member_id") ?? "");
  if (!group_id || !member_id) return;
  const supabase = await createClient();
  await supabase
    .from("group_members")
    .delete()
    .eq("group_id", group_id)
    .eq("member_id", member_id);
  revalidate();
}

// --- Group ↔ subject links -------------------------------------------------

export async function linkGroupSubject(formData: FormData): Promise<void> {
  await requireAdmin();
  const group_id = String(formData.get("group_id") ?? "");
  const subject_id = String(formData.get("subject_id") ?? "");
  if (!group_id || !subject_id) return;
  const supabase = await createClient();
  await supabase
    .from("group_subjects")
    .upsert({ group_id, subject_id }, { onConflict: "group_id,subject_id" });
  revalidate();
}

export async function unlinkGroupSubject(formData: FormData): Promise<void> {
  await requireAdmin();
  const group_id = String(formData.get("group_id") ?? "");
  const subject_id = String(formData.get("subject_id") ?? "");
  if (!group_id || !subject_id) return;
  const supabase = await createClient();
  await supabase
    .from("group_subjects")
    .delete()
    .eq("group_id", group_id)
    .eq("subject_id", subject_id);
  revalidate();
}
