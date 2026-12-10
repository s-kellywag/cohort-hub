"use client";

import { useActionState } from "react";
import {
  requestLoginCode,
  verifyLoginCode,
  type LoginState,
} from "./actions";
import { SITE } from "@/config/site";

// The app owner's contact address comes from the environment, never source.
// If unset, the help text points members at their group admins only.
const ADMIN_CONTACT_EMAIL = process.env.NEXT_PUBLIC_ADMIN_CONTACT_EMAIL ?? "";

const initialState: LoginState = { status: "idle" };

const AMBER_BTN =
  "h-[54px] w-full rounded-xl border-none bg-[#E8B475] font-bold text-[16px] text-[#3A2A12] transition hover:bg-[#DBA45C] disabled:opacity-60";
const FIELD =
  "h-[52px] w-full rounded-xl border-[1.5px] border-[#D6DBDE] bg-[#FAFAFB] px-4 text-[15px] text-[#0E151B] outline-none focus:border-[#023069]";

export function LoginForm({ domain, demo = false }: { domain: string; demo?: boolean }) {
  const [reqState, requestAction, requesting] = useActionState(
    requestLoginCode,
    initialState,
  );

  if (reqState.status === "sent") {
    return <CodeStep email={reqState.email ?? ""} notice={reqState.message} demo={demo} />;
  }

  return (
    <form action={requestAction} className="flex flex-col gap-4">
      <label htmlFor="email" className="block text-[13px] font-semibold text-[#0E151B]">
        Your @{domain} email
      </label>
      <input
        id="email"
        name="email"
        type="email"
        autoComplete="email"
        required
        placeholder={demo ? `student01@${domain}` : `you@${domain}`}
        className={FIELD}
      />
      {reqState.status === "error" && reqState.message ? (
        <p role="alert" className="text-sm text-red-600">
          {reqState.message}
        </p>
      ) : null}
      <button type="submit" disabled={requesting} className={AMBER_BTN}>
        {requesting ? "Sending…" : "Email me a sign-in code"}
      </button>
    </form>
  );
}

function CodeStep({ email, notice, demo }: { email: string; notice?: string; demo: boolean }) {
  const [state, verifyAction, verifying] = useActionState(verifyLoginCode, {
    status: "sent",
    email,
  } as LoginState);

  return (
    <form action={verifyAction} className="flex flex-col gap-4">
      <div
        role="status"
        className="rounded-xl border border-[#CFDFE6] bg-[#EAF0F3] p-3 text-sm text-[#02214A]"
      >
        {notice ?? "Check your email for a sign-in code."}
        {demo ? (
          <span className="mt-1 block font-semibold">
            Demo mode: no email is sent. Use the code 000000.
          </span>
        ) : null}
      </div>
      <input type="hidden" name="email" value={email} />
      <label htmlFor="code" className="block text-[13px] font-semibold text-[#0E151B]">
        Code from your email
      </label>
      <input
        id="code"
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="\d{6,10}"
        maxLength={10}
        required
        autoFocus
        placeholder="Enter the code"
        className={`${FIELD} text-center text-lg tracking-[0.3em]`}
      />
      {state.message && state.message !== notice ? (
        <p role="alert" className="text-sm text-red-600">
          {state.message}
        </p>
      ) : null}
      <button type="submit" disabled={verifying} className={AMBER_BTN}>
        {verifying ? "Verifying…" : "Sign in"}
      </button>
      <SignInHelp />
    </form>
  );
}

/** Self-serve answers to the common "I didn't get a code" questions. */
function SignInHelp() {
  return (
    <details className="group rounded-xl border border-[#E3E7E9] bg-[#FAFAFB] px-4 py-3 text-[13px] leading-relaxed text-[#5A656B]">
      <summary className="cursor-pointer list-none font-semibold text-[#02214A] marker:hidden">
        Didn&apos;t get a code?{" "}
        <span className="font-normal text-[#9AA2A6] group-open:hidden">Tap for help</span>
      </summary>
      <ul className="mt-2 list-disc space-y-1.5 pl-4">
        <li>
          It can take a few minutes. The sender is{" "}
          <strong>{SITE.appName}</strong>.
        </li>
        <li>
          Check your <strong>Junk</strong> folder. Some organization mail systems
          hold it in <strong>quarantine</strong>: search your mailbox for
          &ldquo;{SITE.appName}&rdquo;, or look for a quarantine notice email.
        </li>
        <li>
          The code is <strong>8 digits</strong>. Asking for a new code cancels
          the old one, so always use the <strong>newest</strong> email.
        </li>
        <li>
          Wait a minute before asking again. To request a new code, reload
          this page.
        </li>
        <li>
          Still stuck? Ask one of your group&apos;s admins
          {ADMIN_CONTACT_EMAIL ? (
            <>
              {" "}or email{" "}
              <a href={`mailto:${ADMIN_CONTACT_EMAIL}`} className="font-semibold text-[#023069] underline">
                {ADMIN_CONTACT_EMAIL}
              </a>
            </>
          ) : null}
          .
        </li>
      </ul>
    </details>
  );
}
