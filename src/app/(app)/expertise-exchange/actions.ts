"use server";

import { revalidatePath } from "next/cache";
import { requireMember } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { SITE } from "@/config/site";
import { email } from "@/lib/email";
import { buildIcs, type IcsEvent, type IcsMethod } from "@/lib/ics";
import {
  displayName,
  exchangeSessionUid,
  isSessionVotingClosed,
  isValidWhatsappUrl,
  missingLinkNotice,
  partitionSessionRecipients,
  wallClockToUtc,
  formatDateForViewer,
  platformLabel,
} from "@/lib/expertise-exchange";
import type {
  ExchangeBoxRow,
  ExchangeDateRow,
  ExchangeMeetingPlatform,
  ExchangeSessionMode,
  ExchangeSessionRow,
  ExchangeSessionLogAction,
} from "@/lib/db/types";

export type ActionState = { ok?: boolean; message?: string };

const NAME_MAX = 120;
const URL_MAX = 300;
const LOCATION_MAX = 200;
const PLATFORMS: ExchangeMeetingPlatform[] = ["teams", "zoom", "other"];
const SESSION_MODES: ExchangeSessionMode[] = ["voted", "fixed", "logged"];
/** Default session length used for the .ics DTEND (matches the calendar block). */
const SESSION_DURATION_MS = 60 * 60 * 1000;

/**
 * Revalidate every surface a session touches. Session mutations change both the
 * Expertise Exchange page AND the shared calendar (Phase 3 derives calendar
 * events from confirmed sessions), so both are refreshed in one place — the
 * helper exists so the /calendar refresh is never forgotten.
 */
function revalidateExchange(): void {
  revalidatePath("/expertise-exchange");
  revalidatePath("/calendar");
}

/**
 * Append an audit-log row for a session action. Best-effort: a log failure is
 * swallowed (the live session row remains authoritative) but logged server-side.
 */
async function logSessionAction(
  supabase: Awaited<ReturnType<typeof createClient>>,
  entry: {
    boxId: string;
    action: ExchangeSessionLogAction;
    fromDateId?: string | null;
    toDateId?: string | null;
    platform?: ExchangeMeetingPlatform | null;
    meetingUrl?: string | null;
    actorId: string;
    reason?: string | null;
    sequence: number;
  },
): Promise<void> {
  const { error } = await supabase.from("exchange_session_log").insert({
    box_id: entry.boxId,
    action: entry.action,
    from_date_id: entry.fromDateId ?? null,
    to_date_id: entry.toDateId ?? null,
    meeting_platform: entry.platform ?? null,
    meeting_url: entry.meetingUrl ?? null,
    actor_id: entry.actorId,
    reason: entry.reason ?? null,
    sequence: entry.sequence,
  });
  if (error) {
    console.error(`exchange_session_log insert failed for box ${entry.boxId}:`, error.message);
  }
}

/**
 * Create an expertise box (free-form topic) or a study squad (a study group for
 * a course/subject). Any member may create either. For a squad, `value` is a
 * subject id — the box name is taken from that subject and subject_id is linked,
 * so squads map onto the hub's shared course list. For an expertise box, `value`
 * is a free-text topic name. The case-insensitive unique index guards dupes.
 */
export async function createBox(
  kind: "expertise" | "squad",
  value: string,
): Promise<ActionState> {
  const me = await requireMember();
  const supabase = await createClient();

  if (kind === "squad") {
    const subjectId = String(value ?? "").trim();
    if (!subjectId) return { ok: false, message: "Pick a subject." };
    const { data: subject } = await supabase
      .from("subjects")
      .select("id, name")
      .eq("id", subjectId)
      .maybeSingle();
    if (!subject) return { ok: false, message: "That subject no longer exists." };

    const { error } = await supabase.from("exchange_boxes").insert({
      name: (subject.name as string).slice(0, NAME_MAX),
      kind: "squad",
      subject_id: subjectId,
      created_by: me.id,
    });
    if (error) {
      if (error.code === "23505") {
        return { ok: false, message: `A study squad for "${subject.name}" already exists.` };
      }
      return { ok: false, message: `Failed: ${error.message}` };
    }
    revalidatePath("/expertise-exchange");
    return { ok: true, message: "Study squad created." };
  }

  const name = String(value ?? "").trim().slice(0, NAME_MAX);
  if (!name) return { ok: false, message: "Enter a name first." };

  const { error } = await supabase
    .from("exchange_boxes")
    .insert({ name, kind: "expertise", created_by: me.id });
  if (error) {
    if (error.code === "23505") return { ok: false, message: `"${name}" already exists.` };
    return { ok: false, message: `Failed: ${error.message}` };
  }
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Expertise added." };
}

/** Delete a box (and its cascading rows). Admin-only — RLS enforces it too. */
export async function deleteBox(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (me.role !== "admin") {
    return { ok: false, message: "Only an admin can delete a topic." };
  }
  if (!boxId) return { ok: false, message: "Missing box." };
  const supabase = await createClient();
  const { error } = await supabase.from("exchange_boxes").delete().eq("id", boxId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Topic deleted." };
}

/**
 * Follow / unfollow a topic (toggle `exchange_attendees` for me). Since v4 this
 * is topic-level *interest* — "tell me when something happens here" — and no
 * longer implies a calendar invite: that comes from RSVPing to a session
 * (`toggleRsvp`). Same table as the v3 "register to attend", re-labeled.
 */
export async function toggleFollow(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("exchange_attendees")
    .select("box_id")
    .eq("box_id", boxId)
    .eq("member_id", me.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("exchange_attendees")
      .delete()
      .eq("box_id", boxId)
      .eq("member_id", me.id);
    if (error) return { ok: false, message: `Failed: ${error.message}` };
    revalidatePath("/expertise-exchange");
    return { ok: true, message: "You've unfollowed." };
  }

  const { error } = await supabase
    .from("exchange_attendees")
    .insert({ box_id: boxId, member_id: me.id });
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "You're following this topic." };
}

/**
 * RSVP / un-RSVP me to one session (toggle `exchange_session_rsvps`). Own row
 * only — RLS enforces it. RSVP is what puts you on the calendar invite (v4 §6):
 *
 *   • On a SCHEDULED session (status `confirmed` + a confirmed slot), adding an
 *     RSVP emails me the REQUEST invite immediately — same UID and SEQUENCE as
 *     everyone else's, so I join the existing event rather than a duplicate —
 *     and removing it emails me a CANCEL so it leaves my calendar again.
 *   • On a VOTING session there's no slot yet, so an RSVP just records intent
 *     (headcount); the invite arrives when an expert confirms the slot.
 *
 * An expert of the topic is on the invite list regardless of RSVP, so neither
 * mail is sent to one — a CANCEL would wrongly clear an event they're still
 * invited to, and the REQUEST would just duplicate what they hold. Their RSVP
 * still toggles, since it's also the public headcount.
 *
 * The email is best-effort: a send failure never undoes the committed RSVP.
 */
export async function toggleRsvp(sessionId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!sessionId) return { ok: false, message: "Missing session." };
  const supabase = await createClient();

  const session = await sessionById(supabase, sessionId);
  if (!session) return { ok: false, message: "That session no longer exists." };
  if (session.status === "cancelled") {
    return { ok: false, message: "That session was cancelled — nothing to RSVP to." };
  }
  const isScheduled = session.status === "confirmed" && Boolean(session.confirmed_date_id);

  const { data: expertRow } = await supabase
    .from("exchange_experts")
    .select("box_id")
    .eq("box_id", session.box_id)
    .eq("member_id", me.id)
    .maybeSingle();
  const alreadyInvited = Boolean(expertRow);

  const { data: existing } = await supabase
    .from("exchange_session_rsvps")
    .select("session_id")
    .eq("session_id", sessionId)
    .eq("member_id", me.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("exchange_session_rsvps")
      .delete()
      .eq("session_id", sessionId)
      .eq("member_id", me.id);
    if (error) return { ok: false, message: `Failed: ${error.message}` };
    revalidateExchange();
    if (isScheduled && !alreadyInvited) {
      await notifyOneRsvp(supabase, session, me.id, "CANCEL");
      return { ok: true, message: "You're out — the invite has been removed from your calendar." };
    }
    return { ok: true, message: "You're no longer down to join." };
  }

  const { error } = await supabase
    .from("exchange_session_rsvps")
    .insert({ session_id: sessionId, member_id: me.id });
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidateExchange();
  if (isScheduled && !alreadyInvited) {
    await notifyOneRsvp(supabase, session, me.id, "REQUEST");
    return { ok: true, message: "You're in — the calendar invite is on its way." };
  }
  if (isScheduled) return { ok: true, message: "You're in — you already have the invite." };
  return { ok: true, message: "You're in — you'll get the invite once the date is confirmed." };
}


/** Declare / un-declare myself as an expert of a box (toggle exchange_experts). */
export async function toggleExpert(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };
  const supabase = await createClient();

  const { data: existing } = await supabase
    .from("exchange_experts")
    .select("box_id")
    .eq("box_id", boxId)
    .eq("member_id", me.id)
    .maybeSingle();

  if (existing) {
    const { error } = await supabase
      .from("exchange_experts")
      .delete()
      .eq("box_id", boxId)
      .eq("member_id", me.id);
    if (error) return { ok: false, message: `Failed: ${error.message}` };
    revalidatePath("/expertise-exchange");
    return { ok: true, message: "You're no longer listed as an expert." };
  }

  const { error } = await supabase
    .from("exchange_experts")
    .insert({ box_id: boxId, member_id: me.id });
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "You're listed as an expert." };
}

/**
 * Propose a candidate date for a box. The wall-clock time entered in the chosen
 * IANA zone is converted to a UTC instant (DST-safe) before storing; the zone is
 * kept for display. Any member may propose (RLS: proposed_by = self).
 *
 * Since v4 a date belongs to ONE session's slate (`sessionId`) so each session
 * votes on its own candidates. A null `sessionId` means "a candidate for this
 * topic's next session" — the card adopts those into its first voting session.
 */
export async function proposeDate(
  boxId: string,
  dateTimeLocal: string,
  zone: string,
  sessionId?: string | null,
): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };
  if (!dateTimeLocal) return { ok: false, message: "Pick a date and time." };
  if (!zone) return { ok: false, message: "Pick a timezone." };

  let startsAt: Date;
  try {
    startsAt = wallClockToUtc(dateTimeLocal, zone);
  } catch {
    return { ok: false, message: "That date/time isn't valid." };
  }
  if (Number.isNaN(startsAt.getTime())) {
    return { ok: false, message: "That date/time isn't valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("exchange_dates").insert({
    box_id: boxId,
    session_id: sessionId || null,
    starts_at: startsAt.toISOString(),
    proposed_zone: zone,
    proposed_by: me.id,
  });
  if (error) {
    if (error.code === "23505") {
      return { ok: false, message: "That exact date is already proposed." };
    }
    return { ok: false, message: `Failed: ${error.message}` };
  }

  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Date proposed." };
}

/**
 * Set my ranked preference on a proposed date (2 = ⭐ works, 1 = 〰️ if needed,
 * 0 = ⛔ can't). Upserts my one row per date. Rejected once the session is
 * confirmed or the box's voting deadline has passed. Absence of a row = abstain
 * (see clearVote), which is deliberately distinct from a 0 ("can't").
 */
export async function setVotePreference(
  dateId: string,
  preference: number,
): Promise<ActionState> {
  const me = await requireMember();
  if (!dateId) return { ok: false, message: "Missing date." };
  if (![0, 1, 2].includes(preference)) {
    return { ok: false, message: "Invalid preference." };
  }
  const supabase = await createClient();

  const { data: dateRow } = await supabase
    .from("exchange_dates")
    .select("id, box_id, session_id, withdrawn_at")
    .eq("id", dateId)
    .maybeSingle();
  if (!dateRow) return { ok: false, message: "That date no longer exists." };
  if ((dateRow as ExchangeDateRow).withdrawn_at) {
    return { ok: false, message: "That date was withdrawn." };
  }
  const boxId = (dateRow as ExchangeDateRow).box_id;
  const sessionId = (dateRow as ExchangeDateRow).session_id ?? null;

  // Voting closes once THIS date's own session has a CONFIRMED SLOT. Since v4 a
  // topic has many sessions and a live session is `status='confirmed'` from the
  // moment it opens for voting, so the gate is `status + confirmed_date_id`, not
  // status alone — otherwise a freshly-opened voting session rejects every vote.
  // Per-session (not per-box): a confirmed session must not freeze the next one.
  if (sessionId) {
    const { data: session } = await supabase
      .from("exchange_sessions")
      .select("status, confirmed_date_id")
      .eq("id", sessionId)
      .maybeSingle();
    if (isSessionVotingClosed(session as { status: string; confirmed_date_id: string | null } | null)) {
      return { ok: false, message: "Voting is closed — the session is confirmed." };
    }
  }

  // Respect a voting deadline if the box has one.
  const { data: poll } = await supabase
    .from("exchange_polls")
    .select("voting_deadline_at")
    .eq("box_id", boxId)
    .maybeSingle();
  const deadline = (poll as { voting_deadline_at: string | null } | null)?.voting_deadline_at;
  if (deadline && Date.parse(deadline) < Date.now()) {
    return { ok: false, message: "Voting has closed for this topic." };
  }

  const { error } = await supabase
    .from("exchange_votes")
    .upsert(
      { date_id: dateId, member_id: me.id, preference, session_id: sessionId },
      { onConflict: "date_id,member_id" },
    );
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Preference saved." };
}

/** Retract my vote on a date entirely (back to abstain — no row). */
export async function clearVote(dateId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!dateId) return { ok: false, message: "Missing date." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("exchange_votes")
    .delete()
    .eq("date_id", dateId)
    .eq("member_id", me.id);
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Vote cleared." };
}

/**
 * Withdraw a candidate date (soft-hide — its votes are preserved). RLS allows
 * only the proposer or an admin. Refuses to withdraw the confirmed slot of a
 * live session (cancel/reschedule that first).
 */
export async function withdrawDate(dateId: string): Promise<ActionState> {
  await requireMember();
  if (!dateId) return { ok: false, message: "Missing date." };
  const supabase = await createClient();

  const { data: dateRow } = await supabase
    .from("exchange_dates")
    .select("id, box_id, session_id")
    .eq("id", dateId)
    .maybeSingle();
  if (!dateRow) return { ok: false, message: "That date no longer exists." };

  // Only the session this candidate belongs to can be holding it as its slot.
  const sessionId = (dateRow as ExchangeDateRow).session_id ?? null;
  if (sessionId) {
    const { data: session } = await supabase
      .from("exchange_sessions")
      .select("confirmed_date_id, status")
      .eq("id", sessionId)
      .maybeSingle();
    const s = session as { confirmed_date_id: string | null; status: string } | null;
    if (s && s.status === "confirmed" && s.confirmed_date_id === dateId) {
      return {
        ok: false,
        message: "That date is the confirmed session — cancel or reschedule it first.",
      };
    }
  }

  const { error } = await supabase
    .from("exchange_dates")
    .update({ withdrawn_at: new Date().toISOString() })
    .eq("id", dateId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Date withdrawn." };
}

/** Restore a previously withdrawn candidate date. Proposer or admin (RLS). */
export async function restoreDate(dateId: string): Promise<ActionState> {
  await requireMember();
  if (!dateId) return { ok: false, message: "Missing date." };
  const supabase = await createClient();
  const { error } = await supabase
    .from("exchange_dates")
    .update({ withdrawn_at: null })
    .eq("id", dateId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Date restored." };
}

/**
 * Set (or move) the voting deadline for a box. Expert-of-box or admin only —
 * RLS on exchange_polls enforces it. Stored as a UTC instant from the entered
 * wall-clock + zone, DST-safe.
 */
export async function setVotingDeadline(
  boxId: string,
  deadlineLocal: string,
  zone: string,
): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };
  if (!deadlineLocal) return { ok: false, message: "Pick a deadline date and time." };
  if (!zone) return { ok: false, message: "Pick a timezone." };

  let deadline: Date;
  try {
    deadline = wallClockToUtc(deadlineLocal, zone);
  } catch {
    return { ok: false, message: "That date/time isn't valid." };
  }
  if (Number.isNaN(deadline.getTime())) {
    return { ok: false, message: "That date/time isn't valid." };
  }

  const supabase = await createClient();
  const { error } = await supabase.from("exchange_polls").upsert(
    {
      box_id: boxId,
      voting_deadline_at: deadline.toISOString(),
      set_by: me.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "box_id" },
  );
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Voting deadline set." };
}

/** Clear a box's voting deadline. Expert-of-box or admin only (RLS). */
export async function clearVotingDeadline(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };
  const supabase = await createClient();
  const { error } = await supabase.from("exchange_polls").upsert(
    {
      box_id: boxId,
      voting_deadline_at: null,
      set_by: me.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "box_id" },
  );
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  return { ok: true, message: "Voting deadline cleared." };
}

/**
 * Set (or clear) a topic's group-chat link (v4 §6). Expert-of-topic or admin —
 * the link lives in `exchange_box_meta`, its own table, so setting it never
 * needs UPDATE on `exchange_boxes` (any member can self-declare expert, and
 * boxes stay rename-locked); RLS on that table enforces the same rule.
 *
 * An EMPTY string clears the link — the row is kept (stamped with who cleared
 * it) with `whatsapp_url = null`, so there's no separate "clear" action. Any
 * other value must be a plausible https invite URL: WhatsApp is the expected
 * shape but Signal and other chat invites are just as valid (`isValidWhatsappUrl`).
 */
export async function setBoxWhatsapp(boxId: string, rawUrl: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing topic." };

  const url = String(rawUrl ?? "").trim();
  if (url && !isValidWhatsappUrl(url)) {
    return {
      ok: false,
      message: "That doesn’t look like a group invite link — it should start with https://.",
    };
  }
  if (url.length > URL_MAX) {
    return { ok: false, message: `Keep the link under ${URL_MAX} characters.` };
  }

  const supabase = await createClient();
  if (!(await isExpertOrAdmin(supabase, boxId, me))) {
    return { ok: false, message: "Only an expert of this topic can set the group chat link." };
  }

  const { error } = await supabase.from("exchange_box_meta").upsert(
    {
      box_id: boxId,
      whatsapp_url: url || null,
      set_by: me.id,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "box_id" },
  );
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/expertise-exchange");
  return { ok: true, message: url ? "Group chat link saved." : "Group chat link removed." };
}

/**
 * Archive a topic — soft and reversible (v4 §5.4). Nothing is deleted: the
 * sessions, votes and materials all stay, the card just moves out of the live
 * list until someone restores it. Deleting is still admin-only (`deleteBox`).
 *
 * Creator or admin, deliberately NOT experts — expert is self-declared, so
 * letting one archive would let any member hide any topic. The scoped
 * `exchange_boxes_owner_update` policy enforces the same rule in the database;
 * seeded topics have `created_by = null` and so stay admin-only.
 */
export async function archiveBox(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing topic." };

  const supabase = await createClient();
  const gate = await requireBoxOwner(supabase, boxId, me, "archive");
  if (gate) return gate;

  const { error } = await supabase
    .from("exchange_boxes")
    .update({ archived_at: new Date().toISOString(), archived_by: me.id })
    .eq("id", boxId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidateExchange();
  return { ok: true, message: "Topic archived — nothing was deleted, you can restore it." };
}

/** Bring an archived topic back to the live list. Creator or admin, as archive. */
export async function restoreBox(boxId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing topic." };

  const supabase = await createClient();
  const gate = await requireBoxOwner(supabase, boxId, me, "restore");
  if (gate) return gate;

  const { error } = await supabase
    .from("exchange_boxes")
    .update({ archived_at: null, archived_by: null })
    .eq("id", boxId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidateExchange();
  return { ok: true, message: "Topic restored." };
}

/**
 * Gate an archive/restore to the topic's creator or an admin. Returns null when
 * allowed, or the ActionState to hand straight back when not.
 */
async function requireBoxOwner(
  supabase: Awaited<ReturnType<typeof createClient>>,
  boxId: string,
  me: { id: string; role: string },
  verb: "archive" | "restore",
): Promise<ActionState | null> {
  const { data } = await supabase
    .from("exchange_boxes")
    .select("created_by")
    .eq("id", boxId)
    .maybeSingle();
  const box = data as Pick<ExchangeBoxRow, "created_by"> | null;
  if (!box) return { ok: false, message: "That topic no longer exists." };
  if (box.created_by !== me.id && me.role !== "admin") {
    return { ok: false, message: `Only the topic’s creator or an admin can ${verb} it.` };
  }
  return null;
}

/** True if the member is an admin or a listed expert of the box. */
async function isExpertOrAdmin(
  supabase: Awaited<ReturnType<typeof createClient>>,
  boxId: string,
  me: { id: string; role: string },
): Promise<boolean> {
  if (me.role === "admin") return true;
  const { data } = await supabase
    .from("exchange_experts")
    .select("box_id")
    .eq("box_id", boxId)
    .eq("member_id", me.id)
    .maybeSingle();
  return Boolean(data);
}

/** Box display name (falls back to a generic label). */
async function boxNameOf(
  supabase: Awaited<ReturnType<typeof createClient>>,
  boxId: string,
): Promise<string> {
  const { data } = await supabase
    .from("exchange_boxes")
    .select("name")
    .eq("id", boxId)
    .maybeSingle();
  return (data as Pick<ExchangeBoxRow, "name"> | null)?.name ?? "Expertise Exchange";
}

/** Shape a success ActionState from notification tallies. */
function sendResult(base: string, notified: { sent: number; failed: number }): ActionState {
  const sentPart =
    notified.sent > 0
      ? ` ${notified.sent} notification${notified.sent === 1 ? "" : "s"} sent.`
      : "";
  if (notified.failed > 0) {
    return {
      ok: true,
      message:
        `${base}${sentPart} ${notified.failed} couldn't be sent — the change still applied.`.trim(),
    };
  }
  return { ok: true, message: `${base}${sentPart}`.trim() };
}

/**
 * Validate an optional meeting link. Since v4 a session may have no link at all
 * (in-person, or "link to follow"), so empty input is valid and yields null —
 * but anything actually typed must still be a sane https URL.
 */
function parseOptionalUrl(raw: string | null | undefined): { url: string | null } | { error: string } {
  const url = String(raw ?? "").trim();
  if (!url) return { url: null };
  if (!/^https:\/\//i.test(url)) {
    return { error: "The meeting link must start with https://." };
  }
  if (url.length > URL_MAX) {
    return { error: `Keep the meeting link under ${URL_MAX} characters.` };
  }
  return { url };
}

/** Look up one session and the box it belongs to. Null when it's gone. */
async function sessionById(
  supabase: Awaited<ReturnType<typeof createClient>>,
  sessionId: string,
): Promise<ExchangeSessionRow | null> {
  const { data } = await supabase
    .from("exchange_sessions")
    .select(
      "id, box_id, mode, confirmed_date_id, meeting_platform, meeting_url, location, " +
        "confirmed_by, status, sequence, cancelled_at, cancelled_by, cancel_reason, " +
        "rescheduled_from_date_id, created_at, updated_at",
    )
    .eq("id", sessionId)
    .maybeSingle();
  return (data as unknown as ExchangeSessionRow) ?? null;
}

/**
 * A candidate date usable by `sessionId`: it must belong to the same box and be
 * either already on that session's slate or still unfiled (`session_id` null —
 * "a candidate for this topic's next session", incl. every pre-v4 date). Dates
 * are never re-stamped: RLS lets only the proposer update a date row, so the
 * slate is resolved at read time instead.
 */
async function usableDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  dateId: string,
  boxId: string,
  sessionId: string,
): Promise<{ date: ExchangeDateRow } | { error: string }> {
  const { data } = await supabase
    .from("exchange_dates")
    .select("id, box_id, session_id, starts_at, proposed_zone, withdrawn_at")
    .eq("id", dateId)
    .maybeSingle();
  const date = data as ExchangeDateRow | null;
  if (!date || date.box_id !== boxId) {
    return { error: "That date isn't one of this topic's proposed dates." };
  }
  if (date.session_id && date.session_id !== sessionId) {
    return { error: "That date belongs to another session of this topic." };
  }
  if (date.withdrawn_at) {
    return { error: "That date was withdrawn — restore it or pick another." };
  }
  return { date };
}

/**
 * Create a new session on a topic (v4 §6). A topic is a standing circle, so it
 * accumulates sessions over time and each one runs its own vote, carries its own
 * link and hangs its own materials. Expert-of-topic (or admin) only. Three modes:
 *
 *   `voted`  — opens a session in the voting state (no date yet). Candidate
 *              dates proposed from here attach to it; an expert confirms the
 *              winner later via `confirmSession`.
 *   `fixed`  — the time is already known, so the session is scheduled straight
 *              away and voting is skipped. The link is optional (in-person
 *              sessions and "link to follow" are both valid); an invite goes out
 *              exactly as a confirmation would.
 *   `logged` — a past session recorded after the fact, purely to hang a
 *              recording on. NO invite is ever sent for one.
 */
export async function createSession(
  boxId: string,
  mode: string,
  opts: {
    /** `fixed`/`logged`: wall-clock start, interpreted in `zone`. */
    startsAt?: string;
    zone?: string;
    platform?: string;
    url?: string;
    location?: string;
  } = {},
): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing topic." };
  const sessionMode = SESSION_MODES.includes(mode as ExchangeSessionMode)
    ? (mode as ExchangeSessionMode)
    : null;
  if (!sessionMode) return { ok: false, message: "Pick how you want to schedule this." };

  const platform = PLATFORMS.includes(opts.platform as ExchangeMeetingPlatform)
    ? (opts.platform as ExchangeMeetingPlatform)
    : "teams";
  const parsed = parseOptionalUrl(opts.url);
  if ("error" in parsed) return { ok: false, message: parsed.error };
  const location = String(opts.location ?? "").trim().slice(0, LOCATION_MAX) || null;

  // `fixed`/`logged` need a start time up front; `voted` deliberately has none.
  let startsAt: Date | null = null;
  if (sessionMode !== "voted") {
    if (!opts.startsAt) return { ok: false, message: "Pick a date and time." };
    if (!opts.zone) return { ok: false, message: "Pick a timezone." };
    try {
      startsAt = wallClockToUtc(opts.startsAt, opts.zone);
    } catch {
      return { ok: false, message: "That date/time isn't valid." };
    }
    if (Number.isNaN(startsAt.getTime())) {
      return { ok: false, message: "That date/time isn't valid." };
    }
    const nowMs = Date.now();
    if (sessionMode === "logged" && startsAt.getTime() >= nowMs) {
      return { ok: false, message: "A logged session must be in the past." };
    }
    if (sessionMode === "fixed" && startsAt.getTime() < nowMs) {
      return {
        ok: false,
        message: "That time has already passed — use “Log a past session” instead.",
      };
    }
  }

  const supabase = await createClient();
  if (!(await isExpertOrAdmin(supabase, boxId, me))) {
    return { ok: false, message: "Only an expert of this topic can add a session." };
  }

  const { data: created, error: insertError } = await supabase
    .from("exchange_sessions")
    .insert({
      box_id: boxId,
      mode: sessionMode,
      confirmed_date_id: null,
      meeting_platform: platform,
      meeting_url: parsed.url,
      location,
      // Left null for a voting session so the first confirmation pins the
      // organizer; a dated session is organized by whoever booked it.
      confirmed_by: sessionMode === "voted" ? null : me.id,
      status: "confirmed",
      sequence: 0,
    })
    .select("id")
    .maybeSingle();
  if (insertError || !created) {
    return { ok: false, message: `Failed to add the session: ${insertError?.message ?? "unknown error"}` };
  }
  const sessionId = (created as { id: string }).id;

  if (!startsAt) {
    revalidateExchange();
    return { ok: true, message: "Session opened for voting — propose some dates." };
  }

  // Dated modes: the start lives on an exchange_dates row (same shape the whole
  // feature reads), stamped with this session so it never joins another slate.
  const dateId = await ensureSessionDate(supabase, {
    boxId,
    sessionId,
    startsAt,
    zone: opts.zone!,
    proposedBy: me.id,
  });
  if ("error" in dateId) {
    // Roll the empty session back so a failed booking leaves no ghost behind.
    await supabase.from("exchange_sessions").delete().eq("id", sessionId);
    return { ok: false, message: dateId.error };
  }

  const { error: linkError } = await supabase
    .from("exchange_sessions")
    .update({ confirmed_date_id: dateId.id, updated_at: new Date().toISOString() })
    .eq("id", sessionId);
  if (linkError) {
    await supabase.from("exchange_sessions").delete().eq("id", sessionId);
    return { ok: false, message: `Failed to add the session: ${linkError.message}` };
  }

  await logSessionAction(supabase, {
    boxId,
    action: "confirmed",
    toDateId: dateId.id,
    platform,
    meetingUrl: parsed.url,
    actorId: me.id,
    sequence: 0,
  });

  revalidateExchange();

  // A logged session is history — nobody wants an invite to it.
  if (sessionMode === "logged") {
    return { ok: true, message: "Past session logged — add the recording below." };
  }

  const boxName = await boxNameOf(supabase, boxId);
  const notified = await notifyBoxParticipants({
    boxId,
    sessionId,
    boxName,
    date: dateId.date,
    platform,
    meetingUrl: parsed.url,
    location,
    organizerId: me.id,
    method: "REQUEST",
    status: "CONFIRMED",
    sequence: 0,
    kind: "confirmed",
  });
  const notice = missingLinkNotice({
    hasLink: Boolean(parsed.url),
    hasLocation: Boolean(location),
    startsAt: startsAt.toISOString(),
    nowMs: Date.now(),
  });
  const result = sendResult("Session scheduled.", notified);
  return notice ? { ...result, message: `${result.message} ${notice}` } : result;
}

/**
 * Get (or create) the exchange_dates row a dated session hangs off. `starts_at`
 * is unique per box, so a fixed/logged session booked on an instant somebody
 * already proposed reuses that candidate rather than failing on the 23505.
 */
async function ensureSessionDate(
  supabase: Awaited<ReturnType<typeof createClient>>,
  args: { boxId: string; sessionId: string; startsAt: Date; zone: string; proposedBy: string },
): Promise<{ id: string; date: ExchangeDateRow } | { error: string }> {
  const startIso = args.startsAt.toISOString();
  const { data: inserted, error } = await supabase
    .from("exchange_dates")
    .insert({
      box_id: args.boxId,
      session_id: args.sessionId,
      starts_at: startIso,
      proposed_zone: args.zone,
      proposed_by: args.proposedBy,
    })
    .select("id, box_id, session_id, starts_at, proposed_zone, withdrawn_at")
    .maybeSingle();

  if (!error && inserted) {
    const date = inserted as ExchangeDateRow;
    return { id: date.id, date };
  }
  if (error && error.code !== "23505") {
    return { error: `Failed to add the session: ${error.message}` };
  }

  // Someone already proposed this exact instant for this topic — reuse it,
  // unless it's already the confirmed slot of a different session.
  const { data: existing } = await supabase
    .from("exchange_dates")
    .select("id, box_id, session_id, starts_at, proposed_zone, withdrawn_at")
    .eq("box_id", args.boxId)
    .eq("starts_at", startIso)
    .maybeSingle();
  const date = existing as ExchangeDateRow | null;
  if (!date) return { error: "That date/time couldn't be saved — try another slot." };
  if (date.session_id && date.session_id !== args.sessionId) {
    return { error: "Another session of this topic is already booked at that time." };
  }
  return { id: date.id, date };
}

/**
 * Confirm a session's slot (v4 §6) — its first confirmation, or a re-booking
 * after a cancellation. Keyed by `sessionId` since a topic now has many.
 * Expert-of-topic (or admin) only; server-verified and RLS-enforced. The
 * platform and link are OPTIONAL (in-person, or link-to-follow); when a future
 * session has neither link nor location the toast nudges for one. Refuses when
 * the session is already scheduled (reschedule/cancel it instead). Emails the
 * experts + everyone who RSVP'd a REQUEST invite, and nudges the topic's other
 * followers to RSVP; best-effort (an email failure never rolls back the
 * committed session).
 */
export async function confirmSession(
  sessionId: string,
  dateId: string,
  platform?: string,
  rawUrl?: string,
  rawLocation?: string,
): Promise<ActionState> {
  const me = await requireMember();
  if (!sessionId || !dateId) return { ok: false, message: "Missing session or date." };

  const parsed = parseOptionalUrl(rawUrl);
  if ("error" in parsed) return { ok: false, message: parsed.error };

  const supabase = await createClient();
  const session = await sessionById(supabase, sessionId);
  if (!session) return { ok: false, message: "That session no longer exists." };
  const boxId = session.box_id;

  if (!(await isExpertOrAdmin(supabase, boxId, me))) {
    return { ok: false, message: "Only an expert of this topic can confirm a session." };
  }

  const meetingPlatform = PLATFORMS.includes(platform as ExchangeMeetingPlatform)
    ? (platform as ExchangeMeetingPlatform)
    : session.meeting_platform;
  const location =
    rawLocation === undefined
      ? session.location
      : String(rawLocation).trim().slice(0, LOCATION_MAX) || null;

  const found = await usableDate(supabase, dateId, boxId, sessionId);
  if ("error" in found) return { ok: false, message: found.error };
  const date = found.date;

  // A session that already has a slot must be rescheduled, not re-confirmed.
  if (session.status === "confirmed" && session.confirmed_date_id) {
    return {
      ok: false,
      message: "This session is already scheduled — reschedule or cancel it instead.",
    };
  }
  const isRebook = session.status === "cancelled";
  const newSequence = session.sequence + 1;
  // Pin the organizer to the original confirmer so invites keep a stable ORGANIZER.
  const organizerId = session.confirmed_by ?? me.id;

  const { data: updated, error: updateError } = await supabase
    .from("exchange_sessions")
    .update({
      confirmed_date_id: dateId,
      meeting_platform: meetingPlatform,
      meeting_url: parsed.url,
      location,
      confirmed_by: organizerId,
      status: "confirmed",
      sequence: newSequence,
      cancelled_at: null,
      cancelled_by: null,
      cancel_reason: null,
      rescheduled_from_date_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("sequence", session.sequence)
    .select("id");
  if (updateError) return { ok: false, message: `Failed to confirm: ${updateError.message}` };
  if (!updated || updated.length === 0) {
    return { ok: false, message: "Someone else just changed this session — reload and try again." };
  }

  await logSessionAction(supabase, {
    boxId,
    action: isRebook ? "rebooked" : "confirmed",
    toDateId: dateId,
    platform: meetingPlatform,
    meetingUrl: parsed.url,
    actorId: me.id,
    sequence: newSequence,
  });

  revalidateExchange();

  const boxName = await boxNameOf(supabase, boxId);
  const notified = await notifyBoxParticipants({
    boxId,
    sessionId,
    boxName,
    date,
    platform: meetingPlatform,
    meetingUrl: parsed.url,
    location,
    organizerId,
    method: "REQUEST",
    status: "CONFIRMED",
    sequence: newSequence,
    kind: "confirmed",
  });
  const notice = missingLinkNotice({
    hasLink: Boolean(parsed.url),
    hasLocation: Boolean(location),
    startsAt: date.starts_at,
    nowMs: Date.now(),
  });
  const result = sendResult("Session confirmed.", notified);
  return notice ? { ...result, message: `${result.message} ${notice}` } : result;
}

/**
 * Reschedule a scheduled session (or just change its link — pass the current
 * date). Keyed by `sessionId`. Expert-of-topic/admin only. Sends a REQUEST
 * update so the same UID + higher SEQUENCE supersedes the prior invite
 * everywhere. Guarded against concurrent edits by an optimistic compare-and-set
 * on `sequence`.
 */
export async function rescheduleSession(
  sessionId: string,
  newDateId: string,
  platform?: string,
  rawUrl?: string,
  reason?: string,
  rawLocation?: string,
): Promise<ActionState> {
  const me = await requireMember();
  if (!sessionId || !newDateId) return { ok: false, message: "Missing session or date." };

  const parsed = parseOptionalUrl(rawUrl);
  if ("error" in parsed) return { ok: false, message: parsed.error };

  const supabase = await createClient();
  const session = await sessionById(supabase, sessionId);
  if (!session) return { ok: false, message: "That session no longer exists." };
  const boxId = session.box_id;

  if (!(await isExpertOrAdmin(supabase, boxId, me))) {
    return { ok: false, message: "Only an expert of this topic can reschedule a session." };
  }
  if (session.status !== "confirmed" || !session.confirmed_date_id) {
    return { ok: false, message: "There's no scheduled session to reschedule." };
  }

  const meetingPlatform = PLATFORMS.includes(platform as ExchangeMeetingPlatform)
    ? (platform as ExchangeMeetingPlatform)
    : session.meeting_platform;
  const location =
    rawLocation === undefined
      ? session.location
      : String(rawLocation).trim().slice(0, LOCATION_MAX) || null;

  const found = await usableDate(supabase, newDateId, boxId, sessionId);
  if ("error" in found) return { ok: false, message: found.error };
  const date = found.date;

  const newSequence = session.sequence + 1;
  const { data: updated, error } = await supabase
    .from("exchange_sessions")
    .update({
      confirmed_date_id: newDateId,
      meeting_platform: meetingPlatform,
      meeting_url: parsed.url,
      location,
      rescheduled_from_date_id: session.confirmed_date_id,
      sequence: newSequence,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("sequence", session.sequence)
    .select("id");
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  if (!updated || updated.length === 0) {
    return { ok: false, message: "Someone else just changed this session — reload and try again." };
  }

  await logSessionAction(supabase, {
    boxId,
    action: "rescheduled",
    fromDateId: session.confirmed_date_id,
    toDateId: newDateId,
    platform: meetingPlatform,
    meetingUrl: parsed.url,
    actorId: me.id,
    reason: reason ?? null,
    sequence: newSequence,
  });

  revalidateExchange();

  const boxName = await boxNameOf(supabase, boxId);
  const notified = await notifyBoxParticipants({
    boxId,
    sessionId,
    boxName,
    date,
    platform: meetingPlatform,
    meetingUrl: parsed.url,
    location,
    organizerId: session.confirmed_by ?? me.id,
    method: "REQUEST",
    status: "CONFIRMED",
    sequence: newSequence,
    kind: "updated",
    reason,
  });
  const notice = missingLinkNotice({
    hasLink: Boolean(parsed.url),
    hasLocation: Boolean(location),
    startsAt: date.starts_at,
    nowMs: Date.now(),
  });
  const result = sendResult("Session updated.", notified);
  return notice ? { ...result, message: `${result.message} ${notice}` } : result;
}

/**
 * Cancel a scheduled session. Soft state only — the row is kept (so the topic,
 * its materials and its history survive) and a tombstone shows on the timeline.
 * Sends a CANCEL invite so the event is removed from participants' calendars.
 * Guarded by a compare-and-set on `sequence`.
 */
export async function cancelSession(sessionId: string, reason?: string): Promise<ActionState> {
  const me = await requireMember();
  if (!sessionId) return { ok: false, message: "Missing session." };

  const supabase = await createClient();
  const session = await sessionById(supabase, sessionId);
  if (!session) return { ok: false, message: "That session no longer exists." };

  if (!(await isExpertOrAdmin(supabase, session.box_id, me))) {
    return { ok: false, message: "Only an expert of this topic can cancel a session." };
  }
  if (session.status !== "confirmed") {
    return { ok: false, message: "There's no scheduled session to cancel." };
  }

  const newSequence = session.sequence + 1;
  const { data: updated, error } = await supabase
    .from("exchange_sessions")
    .update({
      status: "cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: me.id,
      cancel_reason: reason ?? null,
      sequence: newSequence,
      updated_at: new Date().toISOString(),
    })
    .eq("id", sessionId)
    .eq("sequence", session.sequence)
    .select("id");
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  if (!updated || updated.length === 0) {
    return { ok: false, message: "Someone else just changed this session — reload and try again." };
  }

  await logSessionAction(supabase, {
    boxId: session.box_id,
    action: "cancelled",
    fromDateId: session.confirmed_date_id,
    platform: session.meeting_platform,
    meetingUrl: session.meeting_url,
    actorId: me.id,
    reason: reason ?? null,
    sequence: newSequence,
  });

  revalidateExchange();

  const notified = await notifyCancellation(supabase, session, newSequence, me.id, reason);
  return sendResult("Session cancelled — the topic stays open for re-booking.", notified);
}

/** Re-send the cancellation invite for a cancelled session (for stragglers). */
export async function resendCancellation(sessionId: string): Promise<ActionState> {
  const me = await requireMember();
  if (!sessionId) return { ok: false, message: "Missing session." };
  const supabase = await createClient();
  const session = await sessionById(supabase, sessionId);
  if (!session) return { ok: false, message: "That session no longer exists." };
  if (!(await isExpertOrAdmin(supabase, session.box_id, me))) {
    return { ok: false, message: "Only an expert of this topic can do that." };
  }
  if (session.status !== "cancelled") {
    return { ok: false, message: "There's no cancelled session to notify about." };
  }

  const notified = await notifyCancellation(supabase, session, session.sequence, me.id);
  return sendResult("Cancellation re-sent.", notified);
}

/** Shared cancellation notify: resolves the cancelled slot's date, then emails a CANCEL. */
async function notifyCancellation(
  supabase: Awaited<ReturnType<typeof createClient>>,
  session: ExchangeSessionRow,
  sequence: number,
  actorId: string,
  reason?: string,
): Promise<{ sent: number; failed: number }> {
  let date: ExchangeDateRow | null = null;
  if (session.confirmed_date_id) {
    const { data: d } = await supabase
      .from("exchange_dates")
      .select("id, box_id, starts_at, proposed_zone")
      .eq("id", session.confirmed_date_id)
      .maybeSingle();
    date = (d as ExchangeDateRow) ?? null;
  }
  const boxName = await boxNameOf(supabase, session.box_id);
  return notifyBoxParticipants({
    boxId: session.box_id,
    sessionId: session.id,
    boxName,
    date,
    platform: session.meeting_platform,
    meetingUrl: session.meeting_url,
    location: session.location,
    organizerId: session.confirmed_by ?? actorId,
    method: "CANCEL",
    status: "CANCELLED",
    sequence,
    kind: "cancelled",
    reason,
  });
}

/**
 * Email one member the invite (or its cancellation) for a session they just
 * RSVP'd to / dropped out of. Reuses the group machinery so the UID, SEQUENCE
 * and pinned organizer match the invite everyone else already holds — the
 * member joins the existing calendar event rather than creating a duplicate.
 * The session sequence is deliberately NOT bumped: one person's RSVP must not
 * re-issue the invite to the whole room. Best-effort, like every other send.
 */
async function notifyOneRsvp(
  supabase: Awaited<ReturnType<typeof createClient>>,
  session: ExchangeSessionRow,
  memberId: string,
  method: IcsMethod,
): Promise<void> {
  let date: ExchangeDateRow | null = null;
  if (session.confirmed_date_id) {
    const { data: d } = await supabase
      .from("exchange_dates")
      .select("id, box_id, starts_at, proposed_zone")
      .eq("id", session.confirmed_date_id)
      .maybeSingle();
    date = (d as ExchangeDateRow) ?? null;
  }
  if (!date) return;

  const boxName = await boxNameOf(supabase, session.box_id);
  await notifyBoxParticipants({
    boxId: session.box_id,
    sessionId: session.id,
    boxName,
    date,
    platform: session.meeting_platform,
    meetingUrl: session.meeting_url,
    location: session.location,
    organizerId: session.confirmed_by ?? memberId,
    method,
    status: method === "CANCEL" ? "CANCELLED" : "CONFIRMED",
    sequence: session.sequence,
    kind: method === "CANCEL" ? "rsvp-dropped" : "rsvp-joined",
    // Only this member hears about it — everyone else's invite is untouched.
    restrictTo: [memberId],
  });
}

/**
 * Attach a material link (recording, slides, notes) to a topic. Stored as a
 * `resources` row tagged with the box, so it shows on the card AND in the shared
 * Resources shelf under the box's course bucket. Passing a `sessionId` files it
 * under that specific session too, so a topic's recordings stay attached to the
 * session they came from (v4 §5.5/§6). Any member may add one (attendees often
 * share the recording). Links only — https URLs.
 */
export async function addSessionMaterial(
  boxId: string,
  sessionId: string | null,
  rawUrl: string,
  rawTitle: string,
): Promise<ActionState> {
  const me = await requireMember();
  if (!boxId) return { ok: false, message: "Missing box." };

  const url = String(rawUrl ?? "").trim();
  if (!/^https:\/\//i.test(url)) {
    return { ok: false, message: "The material link must start with https://." };
  }
  if (url.length > URL_MAX) {
    return { ok: false, message: `Keep the link under ${URL_MAX} characters.` };
  }
  const title = String(rawTitle ?? "").trim().slice(0, NAME_MAX) || "Session recording";

  const supabase = await createClient();
  const { data: box } = await supabase
    .from("exchange_boxes")
    .select("name")
    .eq("id", boxId)
    .maybeSingle();
  if (!box) return { ok: false, message: "That topic no longer exists." };

  // A session id from another topic would file the material under a session the
  // card never renders — verify it belongs here before trusting it.
  let filedSessionId: string | null = null;
  if (sessionId) {
    const { data: session } = await supabase
      .from("exchange_sessions")
      .select("id, box_id")
      .eq("id", sessionId)
      .maybeSingle();
    if (!session || (session as { box_id: string }).box_id !== boxId) {
      return { ok: false, message: "That session isn't part of this topic." };
    }
    filedSessionId = sessionId;
  }

  // course = the box name (a squad's name is its subject), so squad materials
  // file under the subject's Resources bucket and expertise materials under the
  // topic's own bucket.
  const { error } = await supabase.from("resources").insert({
    course: box.name as string,
    title,
    url,
    file_path: null,
    exchange_box_id: boxId,
    exchange_session_id: filedSessionId,
    // Exchange materials are recordings by default — this is the `kind` tag the
    // /resources shelf sub-groups on (§5.5).
    kind: "recording",
    uploaded_by: me.id,
  });
  if (error) return { ok: false, message: `Failed: ${error.message}` };

  revalidatePath("/expertise-exchange");
  revalidatePath("/resources");
  return { ok: true, message: "Material added — also on the Resources shelf." };
}

/** Remove a material (uploader or admin — RLS enforces). */
export async function removeSessionMaterial(resourceId: string): Promise<ActionState> {
  await requireMember();
  if (!resourceId) return { ok: false, message: "Missing material." };
  const supabase = await createClient();
  const { error } = await supabase.from("resources").delete().eq("id", resourceId);
  if (error) return { ok: false, message: `Failed: ${error.message}` };
  revalidatePath("/expertise-exchange");
  revalidatePath("/resources");
  return { ok: true, message: "Material removed." };
}

/**
 * Email a session's audience, split two ways since v4 §6:
 *
 *   • **Invite** — the topic's experts ∪ this session's RSVPs. They get the
 *     .ics: a REQUEST for a confirm/reschedule, a CANCEL that removes the event
 *     (same UID, higher SEQUENCE, MIME method matching the in-body METHOD so
 *     Outlook honors it).
 *   • **Notice** — followers who haven't RSVP'd. Following is interest, not
 *     attendance, so they get a lighter .ics-FREE "a session is scheduled —
 *     RSVP in the hub to get the invite" note, and only when something is
 *     actually being scheduled (never on a cancel).
 *
 * The two lists are disjoint (`partitionSessionRecipients`), so nobody is
 * emailed twice and a follower who is also an expert/RSVP gets the invite only.
 * `restrictTo` narrows who is *emailed* without changing the event itself — the
 * .ics ATTENDEE list stays the full invite list — which is how a single member's
 * RSVP joins the existing event instead of re-issuing it to the whole room.
 * Emails/organizer are resolved server-side via the service role. All errors are
 * swallowed so the caller's committed session change is never undone.
 */
async function notifyBoxParticipants(args: {
  boxId: string;
  /** The session being notified about — keys the .ics UID (v4 §9). */
  sessionId: string;
  boxName: string;
  /** The session slot (for DTSTART). Null skips the .ics but still emails. */
  date: ExchangeDateRow | null;
  platform: ExchangeMeetingPlatform;
  /** Null for in-person sessions / "link to follow" — the join lines are dropped. */
  meetingUrl: string | null;
  /** Free-text venue for an in-person session; used as the .ics LOCATION. */
  location?: string | null;
  /** The pinned organizer (original confirmer) — resolved to an ORGANIZER line. */
  organizerId: string;
  method: IcsMethod;
  status: "CONFIRMED" | "CANCELLED";
  sequence: number;
  kind: "confirmed" | "updated" | "cancelled" | "rsvp-joined" | "rsvp-dropped";
  reason?: string | null;
  /** Member ids to actually email. Omit to email the whole audience. */
  restrictTo?: string[];
}): Promise<{ sent: number; failed: number }> {
  const {
    boxId,
    sessionId,
    boxName,
    date,
    platform,
    meetingUrl,
    location,
    organizerId,
    method,
    status,
    sequence,
    kind,
    reason,
    restrictTo,
  } = args;
  const platformName = platformLabel(platform);
  try {
    const admin = createAdminClient();

    const [expertsRes, rsvpsRes, followersRes] = await Promise.all([
      admin.from("exchange_experts").select("member_id").eq("box_id", boxId),
      admin.from("exchange_session_rsvps").select("member_id").eq("session_id", sessionId),
      admin.from("exchange_attendees").select("member_id").eq("box_id", boxId),
    ]);
    const { invite: inviteIds, notify: notifyIds } = partitionSessionRecipients({
      experts: (expertsRes.data ?? []) as { member_id: string }[],
      rsvps: (rsvpsRes.data ?? []) as { member_id: string }[],
      followers: (followersRes.data ?? []) as { member_id: string }[],
    });
    // A cancel/RSVP mail is calendar-only business — followers hear nothing.
    const wantsNotice = kind === "confirmed" || kind === "updated";
    // `restrictTo` ids are treated as invitees even if they're no longer in the
    // audience — an un-RSVP deletes the row before its CANCEL is sent, and that
    // mail still has to reach them.
    const forced = restrictTo ?? [];
    const audienceIds = Array.from(
      new Set([...(wantsNotice ? [...inviteIds, ...notifyIds] : inviteIds), ...forced]),
    );
    if (audienceIds.length === 0) return { sent: 0, failed: 0 };

    const { data: people } = await admin
      .from("members")
      .select("id, name, email")
      .in("id", audienceIds)
      .is("archived_at", null);
    const active = (people ?? []) as { id: string; name: string | null; email: string }[];
    if (active.length === 0) return { sent: 0, failed: 0 };

    const byId = new Map(active.map((p) => [p.id, p]));
    const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((p) => p !== undefined);
    // ATTENDEEs are the whole invite list even when `restrictTo` narrows the
    // mailing — the event must look identical in everyone's calendar.
    const invitees = pick(Array.from(new Set([...inviteIds, ...forced])));
    const allowed = restrictTo ? new Set(restrictTo) : null;
    const inviteTargets = allowed ? invitees.filter((p) => allowed.has(p.id)) : invitees;
    const noticeTargets = wantsNotice
      ? (allowed ? pick(notifyIds).filter((p) => allowed.has(p.id)) : pick(notifyIds))
      : [];
    if (inviteTargets.length === 0 && noticeTargets.length === 0) return { sent: 0, failed: 0 };

    // Resolve the pinned organizer (may not be among current recipients).
    let organizer: { name?: string; email: string } | undefined;
    const inList = byId.get(organizerId);
    if (inList) {
      organizer = { name: inList.name?.trim() || undefined, email: inList.email };
    } else {
      const { data: org } = await admin
        .from("members")
        .select("name, email")
        .eq("id", organizerId)
        .maybeSingle();
      const o = org as { name: string | null; email: string } | null;
      if (o) organizer = { name: o.name?.trim() || undefined, email: o.email };
    }

    // Build the .ics only when we have a slot (DTSTART is required in a VEVENT).
    let ics: string | null = null;
    let paris: { primary: string; sub: string | null } | null = null;
    const isCancelKind = kind === "cancelled" || kind === "rsvp-dropped";
    if (date) {
      const startIso = date.starts_at;
      const endIso = new Date(new Date(startIso).getTime() + SESSION_DURATION_MS).toISOString();
      const event: IcsEvent = {
        // Keyed on the SESSION since v4 — a topic's sessions must move and
        // cancel independently in everyone's calendar.
        uid: exchangeSessionUid(sessionId),
        title: `Expertise Exchange: ${boxName}`,
        start: startIso,
        end: endIso,
        allDay: false,
        location: location ?? meetingUrl ?? "",
        description: [
          `Peer session for "${boxName}" via ${SITE.appName}.`,
          location ? `Where: ${location}` : "",
          kind === "cancelled"
            ? "This session has been cancelled."
            : meetingUrl
              ? `Join the ${platformName} meeting: ${meetingUrl}`
              : location
                ? ""
                : "A joining link hasn't been added yet.",
        ]
          .filter(Boolean)
          .join("\n"),
        organizer,
        attendees: invitees.map((p) => ({ name: p.name?.trim() || undefined, email: p.email })),
        sequence,
        status,
      };
      ics = buildIcs(`Expertise Exchange — ${boxName}`, [event], new Date().toISOString(), method);
      paris = formatDateForViewer(startIso, "Europe/Paris", date.proposed_zone);
    }

    const subject =
      kind === "cancelled"
        ? `[Expertise Exchange] ${boxName} — session cancelled`
        : kind === "updated"
          ? `[Expertise Exchange] ${boxName} — session updated`
          : kind === "rsvp-joined"
            ? `[Expertise Exchange] ${boxName} — you're going`
            : kind === "rsvp-dropped"
              ? `[Expertise Exchange] ${boxName} — you're no longer going`
              : `[Expertise Exchange] ${boxName} — session confirmed`;
    const reasonLine = reason?.trim() ? `Reason: ${reason.trim()}` : "";
    const whenLine = paris ? `${paris.primary}${paris.sub ? ` (${paris.sub})` : ""}` : "";

    let sent = 0;
    let failed = 0;

    const deliver = async (
      to: string,
      body: { subject: string; text: string; html: string },
      attach: boolean,
    ): Promise<void> => {
      try {
        const res = await email.send({
          to,
          subject: body.subject,
          html: body.html,
          text: body.text,
          attachments:
            attach && ics
              ? [
                  {
                    filename: isCancelKind ? "cancel.ics" : "session.ics",
                    content: ics,
                    // MIME method must track the in-body METHOD — Outlook keys off it.
                    contentType: `text/calendar; charset=utf-8; method=${method}`,
                  },
                ]
              : undefined,
        });
        if (res.ok) sent += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
    };

    for (const p of inviteTargets) {
      const greetingName = displayName(p.email);
      let text: string;
      let html: string;

      if (kind === "cancelled") {
        text = [
          `Hi ${greetingName},`,
          "",
          `The session for "${boxName}" has been cancelled.`,
          whenLine ? `It was scheduled for: ${whenLine}` : "",
          reasonLine,
          "",
          `The topic stays open — you can propose new dates and vote again in ${SITE.appName}.`,
          "The cancellation has been sent to your calendar.",
        ]
          .filter(Boolean)
          .join("\n");
        html = [
          `<p>Hi ${greetingName},</p>`,
          `<p>The session for <strong>${boxName}</strong> has been <strong>cancelled</strong>.</p>`,
          whenLine ? `<p><strong>Was scheduled for:</strong> ${whenLine}</p>` : "",
          reasonLine ? `<p>${reasonLine}</p>` : "",
          `<p>The topic stays open — propose new dates and vote again in ${SITE.appName}.</p>`,
        ]
          .filter(Boolean)
          .join("");
      } else if (kind === "rsvp-dropped") {
        text = [
          `Hi ${greetingName},`,
          "",
          `You're no longer down to join the session for "${boxName}".`,
          whenLine ? `It's still going ahead on: ${whenLine}` : "",
          "",
          `It's been removed from your calendar. Changed your mind? RSVP again in ${SITE.appName}.`,
        ]
          .filter(Boolean)
          .join("\n");
        html = [
          `<p>Hi ${greetingName},</p>`,
          `<p>You're no longer down to join the session for <strong>${boxName}</strong>.</p>`,
          whenLine ? `<p><strong>It's still going ahead on:</strong> ${whenLine}</p>` : "",
          `<p>It's been removed from your calendar. Changed your mind? RSVP again in ${SITE.appName}.</p>`,
        ]
          .filter(Boolean)
          .join("");
      } else {
        const headline =
          kind === "updated"
            ? `The session for "${boxName}" has been updated.`
            : kind === "rsvp-joined"
              ? `You're going to the session for "${boxName}".`
              : `A session for "${boxName}" has been confirmed.`;
        text = [
          `Hi ${greetingName},`,
          "",
          headline,
          reasonLine,
          "",
          whenLine ? `When: ${whenLine}` : "",
          location ? `Where: ${location}` : "",
          meetingUrl
            ? `Join the ${platformName} meeting: ${meetingUrl}`
            : location
              ? ""
              : "A joining link hasn't been added yet — check the hub before it starts.",
          "",
          "Your calendar invite is attached (times shown in your own timezone).",
          `See the Expertise Exchange page in ${SITE.appName} for everyone's local time.`,
        ]
          .filter(Boolean)
          .join("\n");
        html = [
          `<p>Hi ${greetingName},</p>`,
          `<p>${headline.replace(boxName, `<strong>${boxName}</strong>`)}</p>`,
          reasonLine ? `<p>${reasonLine}</p>` : "",
          whenLine ? `<p><strong>When:</strong> ${whenLine}</p>` : "",
          location ? `<p><strong>Where:</strong> ${location}</p>` : "",
          meetingUrl
            ? `<p><a href="${meetingUrl}">🔗 Join the ${platformName} meeting</a></p>`
            : location
              ? ""
              : `<p>A joining link hasn’t been added yet — check the hub before it starts.</p>`,
          `<p>Your calendar invite is attached (times shown in your own timezone).</p>`,
        ]
          .filter(Boolean)
          .join("");
      }

      await deliver(p.email, { subject, text, html }, true);
    }

    // Followers who haven't RSVP'd: no .ics, just a nudge. Following stopped
    // implying an auto-invite in v4, so say plainly how to get one.
    const noticeSubject = `[Expertise Exchange] ${boxName} — a session is scheduled`;
    for (const p of noticeTargets) {
      const greetingName = displayName(p.email);
      const headline =
        kind === "updated"
          ? `A session for "${boxName}" — a topic you follow — has moved.`
          : `A session for "${boxName}" — a topic you follow — is scheduled.`;
      const text = [
        `Hi ${greetingName},`,
        "",
        headline,
        whenLine ? `When: ${whenLine}` : "",
        location ? `Where: ${location}` : "",
        "",
        `RSVP in ${SITE.appName} to get the calendar invite.`,
      ]
        .filter(Boolean)
        .join("\n");
      const html = [
        `<p>Hi ${greetingName},</p>`,
        `<p>${headline.replace(boxName, `<strong>${boxName}</strong>`)}</p>`,
        whenLine ? `<p><strong>When:</strong> ${whenLine}</p>` : "",
        location ? `<p><strong>Where:</strong> ${location}</p>` : "",
        `<p><strong>RSVP in ${SITE.appName}</strong> to get the calendar invite.</p>`,
      ]
        .filter(Boolean)
        .join("");

      await deliver(p.email, { subject: noticeSubject, text, html }, false);
    }

    return { sent, failed };
  } catch {
    // Resolving recipients / building the invite failed — the session change stays.
    return { sent: 0, failed: 0 };
  }
}
