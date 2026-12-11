import { requireAdmin } from "@/lib/auth";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/email-domain";
import { getLmsConfig, getWhatsappUrl } from "@/lib/config";
import type {
  AllowlistRow,
  GroupMemberRow,
  GroupRow,
  GroupSubjectRow,
  KeyDateRow,
  MemberRow,
  ResidentialRow,
  SubjectRow,
} from "@/lib/db/types";
import { AddAllowlistForm } from "./AddAllowlistForm";
import { AudienceSelect } from "@/components/AudienceSelect";
import { getCohorts } from "@/lib/cohorts-server";
import { AdminSectionNav } from "./AdminSectionNav";
import { AllowlistTable } from "./AllowlistTable";
import { ClassTimeAdmin } from "./ClassTimeAdmin";
import { CollapsibleSection } from "./CollapsibleSection";
import { GroupManager } from "./GroupManager";
import { MemberSectionsAdmin } from "./MemberSectionsAdmin";
import { PageFlags } from "./PageFlags";
import { KeyDateAdminRow, ResidentialAdminRow } from "./CalendarAdminRows";
import { SurveysAdmin } from "./SurveysAdmin";
import { SwitchAdmin } from "./SwitchAdmin";
import { selectSignedInMembers } from "./allowlist-view";
import { LoginDiagnostics } from "./LoginDiagnostics";
import { getPageFlags } from "@/lib/flags";
import {
  addKeyDate,
  addResidential,
  revokeMember,
  setLmsConfig,
  setMemberRole,
} from "./actions";

export const metadata = { title: "Admin" };

/**
 * Map of auth-user id → `last_sign_in_at` (null if never signed in).
 *
 * A `members` row is created by a DB trigger the moment an `auth.users` row
 * exists — and `inviteUserByEmail` creates that row at *invite* time, before
 * the person has ever logged in. So a `members` row alone doesn't mean someone
 * has signed in; only a non-null `last_sign_in_at` does. We read it from the
 * auth admin API (it isn't mirrored into `public.members`).
 */
async function fetchLastSignIns(): Promise<Map<string, string | null> | null> {
  const adminDb = createAdminClient();
  const map = new Map<string, string | null>();
  const perPage = 1000;
  // Page through all auth users; a cohort is small, so a few pages at most.
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await adminDb.auth.admin.listUsers({ page, perPage });
    if (error) {
      // Without this the Members list silently showed nobody.
      console.error("[admin] couldn't read sign-in times:", error.message);
      return null;
    }
    const users = data?.users ?? [];
    if (users.length === 0) break;
    for (const u of users) map.set(u.id, u.last_sign_in_at ?? null);
    if (users.length < perPage) break;
  }
  return map;
}

export default async function AdminPage() {
  const admin = await requireAdmin();
  const supabase = await createClient();

  const [
    { data: allowlist },
    { data: members },
    { data: keyDates },
    { data: residentials },
    lms,
    whatsappUrl,
    lastSignIns,
    { data: subjects },
    { data: groups },
    { data: groupMembers },
    { data: groupSubjects },
    pageFlags,
  ] = await Promise.all([
    supabase
      .from("allowlist")
      .select("email, role, status, invited_by, created_at, cohort_id")
      .order("created_at", { ascending: true }),
    supabase
      .from("members")
      .select("id, email, name, role, created_at, archived_at")
      .order("created_at", { ascending: true }),
    supabase
      .from("key_dates")
      .select("id, title, course, date, type, is_residential, created_at, cohort_id")
      .order("date", { ascending: true }),
    supabase
      .from("residentials")
      .select("id, name, location, start_date, end_date, sort_order, created_at, cohort_id")
      .order("start_date", { ascending: true }),
    getLmsConfig(),
    getWhatsappUrl(),
    fetchLastSignIns(),
    supabase.from("subjects").select("id, name, code, created_at").order("name", { ascending: true }),
    supabase.from("groups").select("id, name, whatsapp_url, created_at").order("name", { ascending: true }),
    supabase.from("group_members").select("group_id, member_id, created_at"),
    supabase.from("group_subjects").select("group_id, subject_id, created_at"),
    getPageFlags(),
  ]);

  const allowRows = (allowlist ?? []) as AllowlistRow[];
  const cohortBadges = new Map((await getCohorts()).map((c) => [c.id, c.badge]));
  // Only the columns the SELECT fetches (no whatsapp/lms_ics_url/calendar_token
  // — the admin list doesn't need that contact/secret data).
  const memberRows = (members ?? []) as Pick<
    MemberRow,
    "id" | "email" | "name" | "role" | "created_at" | "archived_at"
  >[];
  // Cohort admins see the hub owner as a read-only note (hub_owners(), not a
  // members row, so the owner never joins this cohort's lists or counts).
  const owners = admin.is_owner
    ? []
    : (((await supabase.rpc("hub_owners")).data ?? []) as { name: string | null; email: string }[]).filter(
        (o) => !memberRows.some((m) => m.email === o.email),
      );
  // A member is only shown once they've actually signed in (non-null
  // last_sign_in_at). Invited-but-never-logged-in people still have a members
  // row (created at invite time) — they stay in the Allowlist section above.
  // If sign-in times can't be read, show everyone rather than no one.
  const membersWithSignIn = memberRows.map((m) => ({
    ...m,
    lastSignInAt: lastSignIns ? (lastSignIns.get(m.id) ?? null) : "unknown",
  }));
  const signedInMembers = selectSignedInMembers(membersWithSignIn);
  const pendingCount = memberRows.length - signedInMembers.length;
  const keyDateRows = (keyDates ?? []) as KeyDateRow[];
  const residentialRows = (residentials ?? []) as ResidentialRow[];
  const subjectRows = (subjects ?? []) as SubjectRow[];
  const groupRows = (groups ?? []) as GroupRow[];
  const groupMemberRows = (groupMembers ?? []) as GroupMemberRow[];
  const groupSubjectRows = (groupSubjects ?? []) as GroupSubjectRow[];
  // Anyone with a members row can be assigned to a group (FK → members.id).
  const assignableMembers = memberRows.filter((m) => !m.archived_at);

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Admin console</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Manage the allowlist and member roles. Only allowlisted @{ALLOWED_EMAIL_DOMAIN}{" "}
          addresses can sign in.
        </p>
      </div>

      <AdminSectionNav />

      <CollapsibleSection title="Login diagnostics" id="login-diagnostics">
        <p className="mb-3 text-xs text-[#9AA2A6]">
          Troubleshoot why a magic-link email isn&apos;t arriving. Shows the real
          result of the send path (admin-only).
        </p>
        <LoginDiagnostics defaultEmail={admin.email} />
      </CollapsibleSection>

      <PageFlags flags={pageFlags} />

      <CollapsibleSection title="Add members" id="add-members">
        <AddAllowlistForm
          cohorts={admin.is_owner ? (await getCohorts()).map((c) => ({ id: c.id, name: c.name })) : undefined}
          defaultCohort={admin.cohort_id}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Allowlist" count={allowRows.length} id="allowlist">
        <AllowlistTable
          rows={allowRows.map((r) => ({
            ...r,
            cohort: cohortBadges.get((r as AllowlistRow & { cohort_id?: string }).cohort_id ?? "") ?? undefined,
          }))}
        />
      </CollapsibleSection>

      <CollapsibleSection title="Members" count={signedInMembers.length} id="members">
        {owners.length > 0 ? (
          <p className="mb-3 rounded-xl bg-[#E7EDF1] px-3 py-2 text-sm text-[#1E262C]">
            <span className="font-semibold">Hub owner:</span>{" "}
            {owners.map((o) => o.name || o.email).join(", ")} — can see and manage every cohort, including this one.
          </p>
        ) : null}
        <p className="mb-3 text-xs text-[#9AA2A6]">
          Members appear here after their first sign-in.
          {pendingCount > 0
            ? ` ${pendingCount} invited ${
                pendingCount === 1 ? "person hasn't" : "people haven't"
              } signed in yet — they're listed in the allowlist above.`
            : ""}
        </p>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-[#9AA2A6]">
              <tr className="border-b border-[#EEF1F2]">
                <th className="py-2 pr-4 font-medium">Email</th>
                <th className="py-2 pr-4 font-medium">Name</th>
                <th className="py-2 pr-4 font-medium">Role</th>
                <th className="py-2 pr-4 font-medium">Last sign-in</th>
                <th className="py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {signedInMembers.map((m) => (
                <tr key={m.id} className="border-b border-[#EEF1F2]">
                  <td className="py-2 pr-4 text-[#1E262C]">
                    {m.email}
                    {m.archived_at ? (
                      <span className="ml-2 text-xs text-[#9AA2A6]">
                        (archived)
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 pr-4 text-[#5A656B]">{m.name ?? "—"}</td>
                  <td className="py-2 pr-4">
                    <form action={setMemberRole} className="flex items-center gap-2">
                      <input type="hidden" name="memberId" value={m.id} />
                      <input type="hidden" name="email" value={m.email} />
                      <select
                        name="role"
                        defaultValue={m.role}
                        aria-label={`Role for ${m.email}`}
                        className="rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-xs text-[#0E151B]"
                      >
                        <option value="member">member</option>
                        <option value="admin">admin</option>
                      </select>
                      <button
                        type="submit"
                        aria-label={`Save role for ${m.email}`}
                        className="rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
                      >
                        Save
                      </button>
                    </form>
                  </td>
                  <td className="py-2 pr-4 text-[#9AA2A6]">
                    {m.lastSignInAt ? m.lastSignInAt.slice(0, 10) : "—"}
                  </td>
                  <td className="py-2">
                    <form action={revokeMember}>
                      <input type="hidden" name="memberId" value={m.id} />
                      <input type="hidden" name="email" value={m.email} />
                      <button
                        type="submit"
                        aria-label={`Revoke access for ${m.email}`}
                        className="rounded-md border border-[#E9C9C4] px-2 py-1 text-xs text-[#C0392B] hover:bg-[#FBEEEC]"
                      >
                        Revoke access
                      </button>
                    </form>
                  </td>
                </tr>
              ))}
              {signedInMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-3 text-[#9AA2A6]">
                    No members have signed in yet.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>
      </CollapsibleSection>

      {/* Meeting scheduling: subjects & working groups */}
      <GroupManager
        subjects={subjectRows}
        groups={groupRows}
        members={assignableMembers}
        groupMembers={groupMemberRows}
        groupSubjects={groupSubjectRows}
      />

      {/* Class-timeslot switching (admin config, approvals, summary) */}
      <SwitchAdmin />

      {/* Per-member F1/F2 section editor */}
      <MemberSectionsAdmin />

      {/* Class-time preference polls */}
      <ClassTimeAdmin />

      {/* One-time surveys (builder lives at /admin/surveys) */}
      <SurveysAdmin />

      {/* LMS configuration */}
      <CollapsibleSection title="Links &amp; LMS configuration" id="lms">
        <p className="mb-3 text-xs text-[#9AA2A6]">
          The LMS landing link, the default ICS calendar feed, and the group
          WhatsApp invite. Changing these here updates the app — no code edits.
        </p>
        <form action={setLmsConfig} className="flex flex-col gap-3">
          <label className="text-sm text-[#5A656B]">
            LMS link
            <input
              name="lms_link"
              type="url"
              defaultValue={lms.link}
              placeholder="https://lms.example"
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <label className="text-sm text-[#5A656B]">
            LMS ICS feed URL (optional default; members set their own on Profile)
            <input
              name="lms_ics_url"
              type="url"
              defaultValue={lms.icsUrl}
              placeholder="https://lms.example/feeds/calendars/…ics"
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <label className="text-sm text-[#5A656B]">
            Group WhatsApp invite link
            <input
              name="whatsapp_url"
              type="url"
              defaultValue={whatsappUrl}
              placeholder="https://chat.whatsapp.com/…"
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <button
            type="submit"
            className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
          >
            Save links &amp; LMS config
          </button>
        </form>
      </CollapsibleSection>

      {/* Trips */}
      <CollapsibleSection title="Trips" count={residentialRows.length} id="residentials">
        <form
          action={addResidential}
          className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          <input
            name="name"
            required
            placeholder="Name (e.g. Spring trip)"
            className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <input
            name="location"
            placeholder="Location"
            className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <label className="text-xs text-[#5A656B]">
            Start
            <input
              name="start_date"
              type="date"
              required
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <label className="text-xs text-[#5A656B]">
            End
            <input
              name="end_date"
              type="date"
              required
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <AudienceSelect />
          <button
            type="submit"
            className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
          >
            Add trip
          </button>
        </form>
        <ul className="divide-y divide-[#EEF1F2]">
          {residentialRows.map((r) => (
            <ResidentialAdminRow key={r.id} r={r} />
          ))}
          {residentialRows.length === 0 ? (
            <li className="py-2 text-[#9AA2A6]">No trips set yet.</li>
          ) : null}
        </ul>
      </CollapsibleSection>

      {/* Key academic dates */}
      <CollapsibleSection title="Key dates" count={keyDateRows.length} id="key-dates">
        <form
          action={addKeyDate}
          className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
        >
          <input
            name="title"
            required
            placeholder="Title"
            className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <input
            name="course"
            placeholder="Course (optional)"
            className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <input
            name="type"
            placeholder="Type (e.g. Exam)"
            className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
          <label className="text-xs text-[#5A656B]">
            Date
            <input
              name="date"
              type="date"
              required
              className="mt-1 w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
            />
          </label>
          <label className="flex items-end gap-2 pb-2 text-sm text-[#5A656B]">
            <input type="checkbox" name="is_residential" /> Residential
          </label>
          <AudienceSelect />
          <button
            type="submit"
            className="self-start rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A]"
          >
            Add key date
          </button>
        </form>
        <ul className="divide-y divide-[#EEF1F2]">
          {keyDateRows.map((d) => (
            <KeyDateAdminRow key={d.id} d={d} />
          ))}
          {keyDateRows.length === 0 ? (
            <li className="py-2 text-[#9AA2A6]">No key dates yet.</li>
          ) : null}
        </ul>
      </CollapsibleSection>
    </div>
  );
}
