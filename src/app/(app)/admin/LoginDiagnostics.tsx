"use client";

import { useActionState } from "react";
import { runLoginDiagnostic, type Diagnostic } from "./diagnostics-actions";

const initial: Diagnostic = { ran: false };

function Row({ label, value, good }: { label: string; value: string; good?: boolean }) {
  return (
    <div className="flex justify-between gap-4 border-b border-[#EEF1F2] py-1.5 text-sm">
      <span className="text-[#9AA2A6]">{label}</span>
      <span
        className={
          good === undefined
            ? "text-[#1E262C]"
            : good
              ? "font-medium text-[#023069]"
              : "font-medium text-[#C0392B]"
        }
      >
        {value}
      </span>
    </div>
  );
}

export function LoginDiagnostics({ defaultEmail }: { defaultEmail: string }) {
  const [state, action, pending] = useActionState(runLoginDiagnostic, initial);

  return (
    <div className="flex flex-col gap-3">
      <form action={action} className="flex flex-wrap items-end gap-2">
        <label className="text-xs text-[#9AA2A6]">
          Test email
          <input
            name="email"
            type="email"
            required
            defaultValue={defaultEmail}
            className="mt-1 block w-72 rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-1.5 text-sm text-[#0E151B] outline-none focus:border-[#023069]"
          />
        </label>
        <button
          type="submit"
          disabled={pending}
          className="rounded-[10px] bg-[#023069] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#02214A] disabled:opacity-60"
        >
          {pending ? "Running…" : "Run login diagnostic"}
        </button>
      </form>
      <p className="text-xs text-[#9AA2A6]">
        Runs the real send path and shows the actual result. A successful run
        sends a real magic-link email to that address.
      </p>

      {state.message ? <p className="text-sm text-[#C0392B]">{state.message}</p> : null}

      {state.ran ? (
        <div className="rounded-lg border border-[#E5E9EB] bg-[#F4F6F7] p-4">
          {state.config ? (
            <>
              <Row label="Supabase URL" value={state.config.supabaseUrl || "(missing!)"} good={Boolean(state.config.supabaseUrl)} />
              <Row label="Service-role key present" value={state.config.hasServiceRoleKey ? "yes" : "NO"} good={state.config.hasServiceRoleKey} />
              <Row label="Email provider" value={state.config.emailProvider} />
            </>
          ) : null}
          {state.allowlist ? (
            <Row
              label="On allowlist?"
              value={state.allowlist.found ? `yes (${state.allowlist.status}, ${state.allowlist.role})` : "NO"}
              good={state.allowlist.found && state.allowlist.status === "active"}
            />
          ) : null}
          {state.memberRow ? (
            <Row label="Member row exists?" value={state.memberRow.exists ? `yes (${state.memberRow.role})` : "no (not signed in yet)"} />
          ) : null}
          {state.authUser ? (
            <Row
              label="Auth user exists?"
              value={state.authUser.exists ? `yes (last sign-in: ${state.authUser.lastSignInAt ?? "never"})` : "no"}
            />
          ) : null}
          {state.otp ? (
            <Row
              label="Send attempt"
              value={
                !state.otp.attempted
                  ? "skipped (not allowlisted/active)"
                  : state.otp.ok
                    ? "✓ accepted by Supabase"
                    : `✗ ${state.otp.errorMessage ?? "error"}${state.otp.errorStatus ? ` (status ${state.otp.errorStatus})` : ""}`
              }
              good={state.otp.attempted ? state.otp.ok : undefined}
            />
          ) : null}

          {state.interpretation ? (
            <p className="mt-3 rounded-md bg-white p-3 text-sm text-[#1E262C]">
              💡 {state.interpretation}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
