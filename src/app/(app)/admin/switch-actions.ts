"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { sectionsToCopy, type SectionRow } from "@/lib/sections";

function revalidate() {
  revalidatePath("/admin");
  revalidatePath("/switches");
}

const safeHttp = (v: string) => (v === "" || /^https?:\/\//i.test(v) ? v : "");

// --- member sections --------------------------------------------------------

/** Set (or clear, when section is "") a member's F1/F2 section for a subject. */
export async function setMemberSection(formData: FormData): Promise<void> {
  await requireAdmin();
  const memberId = String(formData.get("member_id") ?? "");
  const subjectId = String(formData.get("subject_id") ?? "");
  const section = String(formData.get("section") ?? "");
  if (!memberId || !subjectId) return;

  const supabase = await createClient();
  if (section === "F1" || section === "F2") {
    await supabase
      .from("member_sections")
      .upsert(
        { member_id: memberId, subject_id: subjectId, section },
        { onConflict: "member_id,subject_id" },
      );
  } else {
    await supabase
      .from("member_sections")
      .delete()
      .eq("member_id", memberId)
      .eq("subject_id", subjectId);
  }
  revalidate();
}

/**
 * Set (or clear) a member's section for the whole year: written to every
 * switch-enabled subject at once, so a member keeps one timeslot for all live
 * classes in the year.
 */
export async function setMemberYearSection(formData: FormData): Promise<void> {
  await requireAdmin();
  const memberId = z.string().uuid().safeParse(formData.get("member_id"));
  const section = String(formData.get("section") ?? "");
  if (!memberId.success) return;

  const supabase = await createClient();
  const { data: subjects } = await supabase.from("subjects").select("id").eq("switch_enabled", true);
  const subjectIds = (subjects ?? []).map((s) => s.id as string);
  if (subjectIds.length === 0) return;

  if (section === "F1" || section === "F2") {
    await supabase.from("member_sections").upsert(
      subjectIds.map((subject_id) => ({ member_id: memberId.data, subject_id, section })),
      { onConflict: "member_id,subject_id" },
    );
  } else if (section === "clear") {
    await supabase
      .from("member_sections")
      .delete()
      .eq("member_id", memberId.data)
      .in("subject_id", subjectIds);
  } else {
    return; // "mixed" placeholder left as is: change nothing
  }
  revalidate();
}

// --- per-subject switching config ------------------------------------------

const SubjectConfigSchema = z.object({
  subjectId: z.string().uuid(),
  switchEnabled: z.boolean(),
  switchesPerStudent: z.number().int().min(0).max(20),
});

export async function setSubjectSwitchConfig(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = SubjectConfigSchema.safeParse({
    subjectId: formData.get("subject_id"),
    switchEnabled: formData.get("switch_enabled") === "on",
    switchesPerStudent: Number(formData.get("switches_per_student") ?? 0),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase
    .from("subjects")
    .update({
      switch_enabled: parsed.data.switchEnabled,
      switches_per_student: parsed.data.switchesPerStudent,
    })
    .eq("id", parsed.data.subjectId);

  // Switching a subject on: carry each member's year section onto it, so a new
  // live virtual class needs no per-member setup. Existing rows are left alone.
  if (parsed.data.switchEnabled) {
    const { data: rows } = await supabase.from("member_sections").select("member_id, subject_id, section");
    const toAdd = sectionsToCopy((rows ?? []) as SectionRow[], parsed.data.subjectId);
    if (toAdd.length > 0) {
      await supabase
        .from("member_sections")
        .upsert(toAdd, { onConflict: "member_id,subject_id", ignoreDuplicates: true });
    }
  }
  revalidate();
}

/** Set the global earlier-session anchor time (drives the 24h deadline). */
export async function setSwitchAnchor(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const time = String(formData.get("time") ?? "").trim();
  if (!/^\d{2}:\d{2}$/.test(time)) return;
  const supabase = await createClient();
  await supabase
    .from("app_config")
    .upsert(
      { cohort_id: admin.cohort_id, key: "SWITCH_EARLIER_START", value: time, updated_by: admin.id, updated_at: new Date().toISOString() },
      { onConflict: "cohort_id,key" },
    );
  revalidate();
}

// --- class days -------------------------------------------------------------

const ClassDaySchema = z.object({
  subjectId: z.string().uuid(),
  date: z.string().min(1),
  earlierCap: z.number().int().min(0).max(100),
  laterCap: z.number().int().min(0).max(100),
});

export async function addClassDay(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = ClassDaySchema.safeParse({
    subjectId: formData.get("subject_id"),
    date: formData.get("date"),
    earlierCap: Number(formData.get("earlier_cap") ?? 2),
    laterCap: Number(formData.get("later_cap") ?? 2),
  });
  if (!parsed.success) return;
  const supabase = await createClient();
  await supabase.from("class_days").upsert(
    {
      subject_id: parsed.data.subjectId,
      date: parsed.data.date,
      earlier_cap: parsed.data.earlierCap,
      later_cap: parsed.data.laterCap,
    },
    { onConflict: "subject_id,date" },
  );
  revalidate();
}

export async function deleteClassDay(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createClient();
  await supabase.from("class_days").delete().eq("id", id);
  revalidate();
}

/** Set the two Zoom links for a class day (only switchers ever see them). */
export async function setClassDayZoom(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const earlier = safeHttp(String(formData.get("earlier_zoom_url") ?? "").trim());
  const later = safeHttp(String(formData.get("later_zoom_url") ?? "").trim());
  const supabase = await createClient();
  await supabase
    .from("class_days")
    .update({ earlier_zoom_url: earlier || null, later_zoom_url: later || null })
    .eq("id", id);
  revalidate();
}

// --- approvals --------------------------------------------------------------

/**
 * The service key skips access rules, so first prove (through the access
 * rules) that this admin may see the request: only requests on their own
 * cohort's classes come back.
 */
async function canManageRequest(id: string): Promise<boolean> {
  const supabase = await createClient();
  const { data } = await supabase.from("switch_requests").select("id").eq("id", id).maybeSingle();
  return Boolean(data);
}

/** Approve a pending request (capacity re-checked) and notify the member with the link. */
export async function approveSwitch(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || !(await canManageRequest(id))) return;
  const db = createAdminClient();

  const { data: req } = await db
    .from("switch_requests")
    .select("id, member_id, class_day_id, to_section, status")
    .eq("id", id)
    .maybeSingle();
  if (!req || req.status !== "pending") return;

  const { data: day } = await db
    .from("class_days")
    .select("id, subject_id, date, earlier_cap, later_cap, earlier_zoom_url, later_zoom_url")
    .eq("id", req.class_day_id)
    .maybeSingle();
  if (!day) return;

  // Capacity re-check at approval time (don't approve past the cap).
  const cap = req.to_section === "F1" ? day.earlier_cap : day.later_cap;
  const { count: approvedInto } = await db
    .from("switch_requests")
    .select("id", { count: "exact", head: true })
    .eq("class_day_id", req.class_day_id)
    .eq("to_section", req.to_section)
    .eq("status", "approved");
  if ((approvedInto ?? 0) >= cap) return; // full — leave pending for the admin to deny

  await db
    .from("switch_requests")
    .update({ status: "approved", decided_by: admin.id, decided_at: new Date().toISOString() })
    .eq("id", id);

  const { data: subject } = await db
    .from("subjects")
    .select("name")
    .eq("id", day.subject_id)
    .maybeSingle();
  const link = req.to_section === "F1" ? day.earlier_zoom_url : day.later_zoom_url;
  await db.from("notifications").insert({
    member_id: req.member_id,
    type: "switch_approved",
    body: `Your class switch for ${subject?.name ?? "your class"} on ${day.date} (→ ${req.to_section}) is approved.${
      link ? " The join link is on your Class switches page." : ""
    }`,
    link: "/switches",
  });
  revalidate();
}

export async function denySwitch(formData: FormData): Promise<void> {
  const admin = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id || !(await canManageRequest(id))) return;
  const db = createAdminClient();
  const { data: req } = await db
    .from("switch_requests")
    .select("id, member_id, class_day_id, status")
    .eq("id", id)
    .maybeSingle();
  if (!req || req.status !== "pending") return;

  await db
    .from("switch_requests")
    .update({ status: "denied", decided_by: admin.id, decided_at: new Date().toISOString() })
    .eq("id", id);
  await db.from("notifications").insert({
    member_id: req.member_id,
    type: "switch_denied",
    body: "Your class switch request was not approved.",
    link: "/switches",
  });
  revalidate();
}
