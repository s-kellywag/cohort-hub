"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { notifyAllMembers } from "@/lib/topics";
import { postCohort } from "@/lib/cohort-scope";

const AnnouncementSchema = z.object({
  title: z.string().trim().min(3, { error: "Add a short title." }).max(160),
  body: z.string().trim().min(3, { error: "Write the announcement." }).max(4000),
  notify: z.boolean().optional(),
});

export type AnnouncementState = { ok?: boolean; message?: string };

/** Post an announcement (admin). Optionally notify all members in-app. */
export async function postAnnouncement(
  _prev: AnnouncementState,
  formData: FormData,
): Promise<AnnouncementState> {
  const admin = await requireAdmin();
  const parsed = AnnouncementSchema.safeParse({
    title: formData.get("title"),
    body: formData.get("body"),
    notify: formData.get("notify") === "on",
  });
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  // Admins may post to their own cohort or to every cohort.
  const cohortId = postCohort(formData.get("audience"), admin.cohort_id, true);
  const supabase = await createClient();
  const { error } = await supabase.from("announcements").insert({
    title: parsed.data.title,
    body: parsed.data.body,
    posted_by: admin.id,
    cohort_id: cohortId,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  if (parsed.data.notify) {
    await notifyAllMembers(
      cohortId,
      "announcement",
      `📣 ${parsed.data.title}`,
      "/announcements",
    );
  }

  revalidatePath("/announcements");
  revalidatePath("/dashboard");
  return { ok: true, message: "Announcement posted." };
}

export async function deleteAnnouncement(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("announcements").delete().eq("id", id);
  revalidatePath("/announcements");
  revalidatePath("/dashboard");
}

// --- comments ---------------------------------------------------------------

export type CommentState = { ok?: boolean; message?: string };

const CommentBody = z
  .string()
  .trim()
  .min(1, { error: "Write a comment." })
  .max(2000, { error: "That comment is too long." });

/** True if the announcement is locked for commenting. */
async function announcementLocked(
  supabase: Awaited<ReturnType<typeof createClient>>,
  announcementId: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("announcements")
    .select("comments_locked")
    .eq("id", announcementId)
    .maybeSingle();
  return Boolean(data?.comments_locked);
}

/** Post an attributed comment on an announcement (blocked when locked). */
export async function addComment(
  _prev: CommentState,
  formData: FormData,
): Promise<CommentState> {
  const member = await requireMember();
  const announcementId = String(formData.get("announcement_id") ?? "");
  const parsed = CommentBody.safeParse(formData.get("body"));
  if (!announcementId) return { ok: false, message: "Missing announcement." };
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  if (await announcementLocked(supabase, announcementId)) {
    return { ok: false, message: "Commenting is locked on this announcement." };
  }
  const { error } = await supabase.from("announcement_comments").insert({
    announcement_id: announcementId,
    member_id: member.id,
    body: parsed.data,
  });
  if (error) return { ok: false, message: "Couldn't post your comment — try again." };

  revalidatePath("/announcements");
  return { ok: true };
}

/** Edit your own comment (blocked when the announcement is locked). */
export async function editComment(
  _prev: CommentState,
  formData: FormData,
): Promise<CommentState> {
  const member = await requireMember();
  const id = String(formData.get("id") ?? "");
  const parsed = CommentBody.safeParse(formData.get("body"));
  if (!id) return { ok: false, message: "Missing comment." };
  if (!parsed.success) return { ok: false, message: parsed.error.issues[0]?.message };

  const supabase = await createClient();
  // Find the parent announcement to honor the lock (admins can still edit/moderate).
  const { data: comment } = await supabase
    .from("announcement_comments")
    .select("announcement_id")
    .eq("id", id)
    .maybeSingle();
  if (!comment) return { ok: false, message: "That comment no longer exists." };
  if (member.role !== "admin" && (await announcementLocked(supabase, comment.announcement_id))) {
    return { ok: false, message: "Commenting is locked on this announcement." };
  }

  // RLS limits this to the author's own comment (or an admin).
  const { error } = await supabase
    .from("announcement_comments")
    .update({ body: parsed.data, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) return { ok: false, message: "Couldn't save your edit — try again." };

  revalidatePath("/announcements");
  return { ok: true };
}

/** Delete a comment — the author's own, or any as an admin (moderation). */
export async function deleteComment(formData: FormData): Promise<void> {
  await requireMember();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("announcement_comments").delete().eq("id", id);
  revalidatePath("/announcements");
}

/** Admin: lock or unlock commenting on an announcement. */
export async function setCommentsLock(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const locked = formData.get("locked") === "true";
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("announcements").update({ comments_locked: locked }).eq("id", id);
  revalidatePath("/announcements");
}
