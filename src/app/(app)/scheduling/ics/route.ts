import { type NextRequest } from "next/server";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { SITE } from "@/config/site";
import { buildIcs, type IcsEvent } from "@/lib/ics";

// Always run fresh; never statically cached.
export const dynamic = "force-dynamic";

/**
 * On-demand calendar file for a working-group meeting.
 *
 * The organizer picks a time on /scheduling and downloads this .ics to add to
 * their own calendar and/or share with teammates (e.g. via the group WhatsApp).
 * It carries the organizer + every group member as ATTENDEEs.
 *
 * IMPORTANT: this writes NOTHING to the database — it is a transient file. In
 * particular it never touches the `events` table, so a team meeting NEVER lands
 * on the cohort-wide shared calendar (/calendar or the subscribe feed).
 *
 * Teammate emails are resolved server-side only (service role, after confirming
 * the caller is a member of the group) and appear solely in the downloaded file.
 */
export async function GET(req: NextRequest) {
  const member = await requireMember();
  const url = new URL(req.url);
  const groupId = url.searchParams.get("group") ?? "";
  const title = (url.searchParams.get("title") ?? "").trim();
  const startParam = url.searchParams.get("start") ?? "";
  const endParam = url.searchParams.get("end") ?? "";
  const location = (url.searchParams.get("location") ?? "").trim();

  // ---- validate ----
  if (!groupId || !title || title.length > 200) {
    return new Response("Missing or invalid meeting details", { status: 400 });
  }
  const startMs = Date.parse(startParam);
  const endMs = Date.parse(endParam);
  if (Number.isNaN(startMs) || Number.isNaN(endMs) || endMs <= startMs) {
    return new Response("Invalid start/end time", { status: 400 });
  }

  // ---- authorize: the caller must be a member of this group ----
  const supabase = await createClient();
  const { data: membership } = await supabase
    .from("group_members")
    .select("group_id")
    .eq("group_id", groupId)
    .eq("member_id", member.id)
    .maybeSingle();
  if (!membership) {
    return new Response("Not a member of this group", { status: 403 });
  }

  const { data: group } = await supabase
    .from("groups")
    .select("name")
    .eq("id", groupId)
    .maybeSingle();
  const groupName = (group?.name as string) ?? "Working group";

  // ---- resolve attendees (emails) server-side via service role ----
  const admin = createAdminClient();
  const { data: gms } = await admin
    .from("group_members")
    .select("member_id")
    .eq("group_id", groupId);
  const memberIds = (gms ?? []).map((g) => g.member_id as string);
  const { data: people } = memberIds.length
    ? await admin
        .from("members")
        .select("name, email")
        .in("id", memberIds)
        .is("archived_at", null)
    : { data: [] as { name: string | null; email: string }[] };

  const attendees = (people ?? []).map((p) => ({
    name: p.name?.trim() || undefined,
    email: p.email as string,
  }));
  const teamNames = (people ?? [])
    .map((p) => p.name?.trim())
    .filter(Boolean)
    .join(", ");

  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(endMs).toISOString();

  const event: IcsEvent = {
    // Deterministic UID so re-downloading the same meeting updates in place.
    uid: `wg-meeting-${groupId}-${startMs}@cohort-hub`,
    title,
    start: startIso,
    end: endIso,
    allDay: false,
    location: location || undefined,
    description: [teamNames ? `Group: ${groupName} — ${teamNames}` : `Group: ${groupName}`,
      `Organized via the ${SITE.appName} meeting scheduler.`].join("\n"),
    organizer: { name: member.name?.trim() || undefined, email: member.email },
    attendees,
  };

  const ics = buildIcs(`${groupName} — ${title}`, [event], new Date().toISOString());

  const filename = `${groupName} ${title}`.replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase() || "meeting";

  return new Response(ics, {
    status: 200,
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}.ics"`,
      "Cache-Control": "no-store",
    },
  });
}
