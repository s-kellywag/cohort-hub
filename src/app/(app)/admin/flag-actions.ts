"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";

/** Toggle a page's visibility to members. Admins always see every page. */
export async function setPageFlag(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const key = String(formData.get("key") ?? "");
  const enabled = formData.get("enabled") === "true";
  if (!key) return;

  const supabase = await createClient();
  await supabase.from("feature_flags").upsert(
    { key, enabled, updated_by: admin.id, updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  // Nav lives in the root layout — revalidate everything so it updates app-wide.
  revalidatePath("/", "layout");
}
