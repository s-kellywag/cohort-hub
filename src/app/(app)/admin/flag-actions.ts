"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { APP_PAGES, archiveKey } from "@/lib/pages";

/** Toggle a page's visibility to members. Admins always see every page. */
export async function setPageFlag(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const key = String(formData.get("key") ?? "");
  const enabled = formData.get("enabled") === "true";
  if (!key) return;

  const supabase = await createClient();
  await supabase.from("feature_flags").upsert(
    { cohort_id: admin.cohort_id, key, enabled, updated_by: admin.id, updated_at: new Date().toISOString() },
    { onConflict: "cohort_id,key" },
  );
  // Nav lives in the root layout — revalidate everything so it updates app-wide.
  revalidatePath("/", "layout");
}

/**
 * Archive or restore a page. Archived pages leave every menu (admins' too) and
 * are closed to members; the show/hide setting is kept for when it is restored.
 */
export async function setPageArchived(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const href = String(formData.get("key") ?? "");
  const archived = formData.get("archived") === "true";
  const page = APP_PAGES.find((p) => p.href === href);
  if (!page || !page.toggleable) return;

  const supabase = await createClient();
  await supabase.from("feature_flags").upsert(
    { cohort_id: admin.cohort_id, key: archiveKey(href), enabled: archived, updated_by: admin.id, updated_at: new Date().toISOString() },
    { onConflict: "cohort_id,key" },
  );
  revalidatePath("/", "layout");
}
