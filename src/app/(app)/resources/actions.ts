"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { normalizeResourceKind, type ResourceKind } from "@/lib/resources";
import { RESOURCE_COURSES } from "./courses";

export type ResourceState = { ok?: boolean; message?: string };

/**
 * Read the optional kind picker. Coerced here rather than validated: an absent or
 * unrecognized value means "other", where an unnarrowed string would hit the
 * `resources_kind_check` constraint as an opaque 23514.
 */
function kindFrom(formData: FormData): ResourceKind {
  const raw = formData.get("kind");
  return normalizeResourceKind(typeof raw === "string" ? raw : null);
}

const LinkSchema = z.object({
  title: z.string().trim().min(2, { error: "Give the link a title." }).max(160),
  course: z.enum(RESOURCE_COURSES).catch("General"),
  url: z
    .string()
    .trim()
    .max(2000)
    .refine((v) => /^https?:\/\/.+/i.test(v), {
      error: "Enter a valid http(s):// link (e.g. a Google Drive URL).",
    }),
});

/** Add a shared resource that's a link (e.g. a Google Drive URL) — no file upload. */
export async function addResourceLink(
  _prev: ResourceState,
  formData: FormData,
): Promise<ResourceState> {
  const member = await requireMember();
  const parsed = LinkSchema.safeParse({
    title: formData.get("title"),
    course: formData.get("course"),
    url: formData.get("url"),
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("resources").insert({
    course: parsed.data.course,
    title: parsed.data.title,
    kind: kindFrom(formData),
    url: parsed.data.url,
    uploaded_by: member.id,
  });
  if (error) {
    console.error("[resources] link save failed:", error.message);
    return { ok: false, message: "Couldn't save the link — please try again." };
  }

  revalidatePath("/resources");
  return { ok: true, message: "Link added." };
}

export async function deleteResource(formData: FormData): Promise<void> {
  await requireMember();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const supabase = await createClient();
  // Delete under the member's RLS (only the uploader or an admin may delete).
  // .select() returns the rows actually deleted — empty if RLS blocked it — so
  // we remove the Storage object ONLY when a row was truly deleted (and only for
  // file resources; links have no stored object). Members can read every resource
  // row, so a pre-SELECT would not have gated this.
  const { data: deleted } = await supabase
    .from("resources")
    .delete()
    .eq("id", id)
    .select("file_path");
  if (deleted && deleted.length > 0 && deleted[0]?.file_path) {
    const admin = createAdminClient();
    await admin.storage.from("resources").remove([deleted[0].file_path as string]);
  }
  revalidatePath("/resources");
}
