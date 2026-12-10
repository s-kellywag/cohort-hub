"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin, requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";

const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024; // 5 MB

const BodySchema = z
  .string()
  .trim()
  .min(4, { error: "Tell us a bit more (at least a few words)." })
  .max(4000);

export type FeedbackState = { ok?: boolean; message?: string };

/** Submit a feedback item, with an optional screenshot stored privately. */
export async function submitFeedback(
  _prev: FeedbackState,
  formData: FormData,
): Promise<FeedbackState> {
  const member = await requireMember();

  const parsed = BodySchema.safeParse(formData.get("body"));
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message };
  }

  let screenshotPath: string | null = null;
  const file = formData.get("screenshot");
  if (file instanceof File && file.size > 0) {
    if (!file.type.startsWith("image/")) {
      return { ok: false, message: "Screenshot must be an image." };
    }
    if (file.size > MAX_SCREENSHOT_BYTES) {
      return { ok: false, message: "Screenshot must be under 5 MB." };
    }
    const admin = createAdminClient();
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-60);
    const path = `${member.id}/${crypto.randomUUID()}-${safeName}`;
    const buffer = Buffer.from(await file.arrayBuffer());
    const { error: upErr } = await admin.storage
      .from("feedback")
      .upload(path, buffer, { contentType: file.type, upsert: false });
    if (upErr) {
      console.error("[feedback] screenshot upload failed:", upErr.message);
      return { ok: false, message: "Couldn't upload the screenshot — try again." };
    }
    screenshotPath = path;
  }

  const supabase = await createClient();
  const { error } = await supabase.from("feedback").insert({
    member_id: member.id,
    body: parsed.data,
    screenshot_path: screenshotPath,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/feedback");
  return { ok: true, message: "Thanks! Your feedback was logged." };
}

/** Admin: mark a feedback item resolved/open. */
export async function setFeedbackStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const status = formData.get("status") === "resolved" ? "resolved" : "open";
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("feedback").update({ status }).eq("id", id);
  revalidatePath("/feedback");
}
