"use client";

import { useActionState } from "react";
import { addToAllowlist, type AdminActionState } from "./actions";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/email-domain";

const initial: AdminActionState = {};

/**
 * `cohorts` is passed only for the hub owner, who may invite people into any
 * cohort. Everyone else's invites join the admin's own cohort.
 */
export function AddAllowlistForm({
  cohorts,
  defaultCohort,
}: {
  cohorts?: { id: string; name: string }[];
  defaultCohort?: string;
} = {}) {
  const [state, action, pending] = useActionState(addToAllowlist, initial);

  return (
    <form action={action} className="flex flex-col gap-3">
      <textarea
        name="emails"
        rows={3}
        required
        aria-label="Email addresses to add to the allowlist"
        placeholder={`Paste @${ALLOWED_EMAIL_DOMAIN} emails (comma, space, or newline separated)`}
        className="rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
      />
      <div className="flex flex-wrap items-center gap-4">
        {cohorts && cohorts.length > 1 ? (
          <label className="text-sm text-[#5A656B]">
            Cohort:{" "}
            <select
              name="cohort_id"
              defaultValue={defaultCohort}
              className="rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-[#0E151B]"
            >
              {cohorts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="text-sm text-[#5A656B]">
          Role:{" "}
          <select
            name="role"
            defaultValue="member"
            className="rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-[#0E151B]"
          >
            <option value="member">member</option>
            <option value="admin">admin</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm text-[#5A656B]">
          <input type="checkbox" name="invite" defaultChecked />
          Email them an invite to sign in
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-[10px] bg-[#023069] px-4 py-2 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add to allowlist"}
        </button>
      </div>
      {state.message ? (
        <p
          aria-live="polite"
          className={`text-sm ${state.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
        >
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
