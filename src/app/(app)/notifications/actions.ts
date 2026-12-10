"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";

/** Mark all of the current member's notifications as read. */
export async function markAllRead(): Promise<void> {
  await requireMember();
  const supabase = await createClient();
  await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .is("read_at", null);
  revalidatePath("/notifications");
  revalidatePath("/dashboard");
}
