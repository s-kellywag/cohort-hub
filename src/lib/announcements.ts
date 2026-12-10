import "server-only";

import { createClient } from "@/lib/db/server";
import type { AnnouncementRow } from "@/lib/db/types";

export async function getAnnouncements(limit?: number): Promise<AnnouncementRow[]> {
  const supabase = await createClient();
  let query = supabase
    .from("announcements")
    .select("id, title, body, posted_by, created_at, comments_locked")
    .order("created_at", { ascending: false });
  if (limit) query = query.limit(limit);
  const { data } = await query;
  return (data ?? []) as AnnouncementRow[];
}
