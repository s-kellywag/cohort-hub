"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { publicEnv } from "@/lib/env";
import { domainsLabel } from "@/lib/email-domain";
import { postCohort } from "@/lib/cohort-scope";
import type { Role } from "@/lib/db/types";
import { parseEmails, safeHttp } from "./allowlist-emails";

const RoleSchema = z.enum(["member", "admin"]);

export type AdminActionState = { ok?: boolean; message?: string };

/** Add one or more emails to the allowlist (bulk paste supported). */
export async function addToAllowlist(
  _prev: AdminActionState,
  formData: FormData,
): Promise<AdminActionState> {
  const admin = await requireAdmin();

  const { valid, invalid } = parseEmails(String(formData.get("emails") ?? ""));
  const role = RoleSchema.catch("member").parse(formData.get("role"));
  const sendInvite = formData.get("invite") === "on";

  if (valid.length === 0) {
    return { ok: false, message: `No valid ${domainsLabel()} emails found.` };
  }

  const supabase = await createClient();
  // New people join the inviting admin's cohort. Only the owner may pick
  // another cohort (the access rules refuse anything else anyway).
  const chosenCohort = String(formData.get("cohort_id") ?? "");
  const cohortId = admin.is_owner && /^[0-9a-f-]{36}$/i.test(chosenCohort) ? chosenCohort : admin.cohort_id;
  const rows = valid.map((email) => ({
    email,
    role: role as Role,
    status: "active" as const,
    invited_by: admin.id,
    cohort_id: cohortId,
  }));
  const { error } = await supabase
    .from("allowlist")
    .upsert(rows, { onConflict: "email" });

  if (error) {
    return { ok: false, message: `Failed: ${error.message}` };
  }

  // Optionally email each member an invite. Uses Supabase's invite (the same
  // SMTP that sends login codes), best-effort — adding to the allowlist already
  // succeeded, so a failed/skipped invite never fails the whole operation.
  let invited = 0;
  let inviteSkipped = 0;
  if (sendInvite) {
    const adminAuth = createAdminClient();
    for (const email of valid) {
      // The invite link only needs to bring them to the sign-in page: they then
      // sign in with a code. (If a mail scanner opens the link first, that just
      // confirms the account; the code still works.)
      const { error: invErr } = await adminAuth.auth.admin.inviteUserByEmail(email, {
        redirectTo: `${publicEnv.siteUrl}/login`,
      });
      if (invErr) {
        // Most common: the person already has an account (already invited / signed
        // in before). That's fine — they can sign in with a code any time.
        inviteSkipped += 1;
        console.info(`[admin] invite skipped for ${email}: ${invErr.message}`);
      } else {
        invited += 1;
      }
    }
  }

  revalidatePath("/admin");
  const skippedNote = invalid.length ? ` (skipped ${invalid.length} invalid)` : "";
  const inviteNote = sendInvite
    ? ` Invited ${invited}${inviteSkipped ? `, ${inviteSkipped} already had accounts` : ""}.`
    : "";
  return {
    ok: true,
    message: `Added ${valid.length} to the allowlist${skippedNote}.${inviteNote}`,
  };
}

/** Flip an allowlist entry between active and revoked. */
export async function setAllowlistStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const email = String(formData.get("email") ?? "").toLowerCase();
  const status = formData.get("status") === "revoked" ? "revoked" : "active";

  const supabase = await createClient();
  await supabase.from("allowlist").update({ status }).eq("email", email);
  revalidatePath("/admin");
}

/** Change a member's role (member ⇄ admin). */
export async function setMemberRole(formData: FormData): Promise<void> {
  await requireAdmin();
  const memberId = String(formData.get("memberId") ?? "");
  const role = RoleSchema.catch("member").parse(formData.get("role"));

  const supabase = await createClient();
  await supabase.from("members").update({ role }).eq("id", memberId);
  // Keep the allowlist role in sync so re-provisioning preserves the role.
  const email = String(formData.get("email") ?? "").toLowerCase();
  if (email) await supabase.from("allowlist").update({ role }).eq("email", email);
  revalidatePath("/admin");
}

/**
 * Revoke a member's access: mark the allowlist entry revoked AND delete the
 * Supabase auth user, which cascades to their `members` row and invalidates
 * their session immediately (brief §4.3 revoke requirement).
 */
export async function revokeMember(formData: FormData): Promise<void> {
  await requireAdmin();
  const memberId = String(formData.get("memberId") ?? "");
  const email = String(formData.get("email") ?? "").toLowerCase();

  const supabase = await createClient();
  // The service key below skips access rules: only revoke someone this admin
  // can see (their own cohort; the owner sees everyone).
  if (memberId) {
    const { data: target } = await supabase.from("members").select("id").eq("id", memberId).maybeSingle();
    if (!target) return;
  }
  if (email) {
    await supabase.from("allowlist").update({ status: "revoked" }).eq("email", email);
  }

  // Deleting the auth user requires the service role; cascades remove the member.
  const adminDb = createAdminClient();
  if (memberId) {
    await adminDb.auth.admin.deleteUser(memberId);
  }
  revalidatePath("/admin");
}

// ---------------------------------------------------------------------------
// Phase 1: LMS config, key dates, trip weeks (admin-only)
// ---------------------------------------------------------------------------

/** Update the LMS landing link, ICS feed URL, and group WhatsApp link. */
export async function setLmsConfig(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  // These two are rendered as link hrefs, so only allow http(s) — a stored
  // javascript:/data: value would otherwise execute on click. Drop anything else.
  const link = safeHttp(String(formData.get("lms_link") ?? "").trim());
  const icsUrl = String(formData.get("lms_ics_url") ?? "").trim();
  const whatsapp = safeHttp(String(formData.get("whatsapp_url") ?? "").trim());

  const now = new Date().toISOString();
  const supabase = await createClient();
  await supabase
    .from("app_config")
    .upsert(
      [
        { cohort_id: admin.cohort_id, key: "LMS_LINK", value: link, updated_by: admin.id, updated_at: now },
        { cohort_id: admin.cohort_id, key: "LMS_ICS_URL", value: icsUrl, updated_by: admin.id, updated_at: now },
        { cohort_id: admin.cohort_id, key: "WHATSAPP_URL", value: whatsapp, updated_by: admin.id, updated_at: now },
      ],
      { onConflict: "cohort_id,key" },
    );
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
}

const KeyDateSchema = z.object({
  title: z.string().trim().min(2).max(140),
  course: z.string().trim().max(140).optional(),
  date: z.string().min(1),
  type: z.string().trim().max(60).optional(),
  is_residential: z.boolean().optional(),
});

export async function addKeyDate(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = KeyDateSchema.safeParse({
    title: formData.get("title"),
    course: formData.get("course") || undefined,
    date: formData.get("date"),
    type: formData.get("type") || undefined,
    is_residential: formData.get("is_residential") === "on",
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  await supabase.from("key_dates").insert({
    title: parsed.data.title,
    course: parsed.data.course ?? null,
    date: parsed.data.date,
    type: parsed.data.type ?? null,
    is_residential: Boolean(parsed.data.is_residential),
    cohort_id: postCohort(formData.get("audience"), admin.cohort_id, true),
  });
  revalidatePath("/admin");
  revalidatePath("/dashboard");
}

/** Edit an existing key date in place (same fields and rules as adding one). */
export async function updateKeyDate(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const parsed = KeyDateSchema.safeParse({
    title: formData.get("title"),
    course: formData.get("course") || undefined,
    date: formData.get("date"),
    type: formData.get("type") || undefined,
    is_residential: formData.get("is_residential") === "on",
  });
  if (!id.success || !parsed.success) return;

  const supabase = await createClient();
  await supabase
    .from("key_dates")
    .update({
      title: parsed.data.title,
      course: parsed.data.course ?? null,
      date: parsed.data.date,
      type: parsed.data.type ?? null,
      is_residential: Boolean(parsed.data.is_residential),
      cohort_id: postCohort(formData.get("audience"), admin.cohort_id, true),
    })
    .eq("id", id.data);
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
}

export async function deleteKeyDate(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("key_dates").delete().eq("id", id);
  revalidatePath("/admin");
  revalidatePath("/dashboard");
}

const ResidentialSchema = z
  .object({
    name: z.string().trim().min(2).max(140),
    location: z.string().trim().max(140).optional(),
    start_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    end_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  })
  .refine((r) => r.end_date >= r.start_date, { message: "End must be on or after start" });

export async function addResidential(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const parsed = ResidentialSchema.safeParse({
    name: formData.get("name"),
    location: formData.get("location") || undefined,
    start_date: formData.get("start_date"),
    end_date: formData.get("end_date"),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  await supabase.from("residentials").insert({
    name: parsed.data.name,
    location: parsed.data.location ?? null,
    start_date: parsed.data.start_date,
    end_date: parsed.data.end_date,
    cohort_id: postCohort(formData.get("audience"), admin.cohort_id, true),
  });
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
}

/** Edit a residential week in place. Stays, events and RSVPs stay attached. */
export async function updateResidential(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = z.string().uuid().safeParse(formData.get("id"));
  const parsed = ResidentialSchema.safeParse({
    name: formData.get("name"),
    location: formData.get("location") || undefined,
    start_date: formData.get("start_date"),
    end_date: formData.get("end_date"),
  });
  if (!id.success || !parsed.success) return;

  const supabase = await createClient();
  await supabase
    .from("residentials")
    .update({
      name: parsed.data.name,
      location: parsed.data.location ?? null,
      start_date: parsed.data.start_date,
      end_date: parsed.data.end_date,
      cohort_id: postCohort(formData.get("audience"), admin.cohort_id, true),
    })
    .eq("id", id.data);
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
  revalidatePath("/residentials");
  revalidatePath(`/residentials/${id.data}`);
}

export async function deleteResidential(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("residentials").delete().eq("id", id);
  revalidatePath("/admin");
  revalidatePath("/dashboard");
  revalidatePath("/calendar");
}
