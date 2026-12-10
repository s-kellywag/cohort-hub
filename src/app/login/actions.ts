"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { ALLOWED_EMAIL_DOMAIN } from "@/lib/email-domain";
import { emailSchemaFor } from "./schema";

const EmailSchema = emailSchemaFor();

export type LoginState = {
  status: "idle" | "sent" | "error";
  email?: string;
  message?: string;
};

/**
 * Step 1 — request a one-time login code.
 *
 * Returns the SAME neutral "sent" result whether or not the email is on the
 * allowlist — never reveals allowlist membership (brief §4.1). On success we
 * carry the email forward so step 2 can verify the code.
 */
export async function requestLoginCode(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = EmailSchema.safeParse({ email: formData.get("email") });

  if (!parsed.success) {
    return {
      status: "error",
      message:
        parsed.error.issues[0]?.message ??
        `Enter a valid @${ALLOWED_EMAIL_DOMAIN} email.`,
    };
  }

  try {
    await auth.sendLoginCode(parsed.data.email);
  } catch (err) {
    console.error("[login] sendLoginCode failed:", err);
    // Still return the neutral success state to avoid leaking allowlist membership.
  }

  return {
    status: "sent",
    email: parsed.data.email,
    message:
      "If you're a cohort member, a sign-in code is on its way to that address.",
  };
}

const CodeSchema = z.object({
  email: z.email().trim().toLowerCase(),
  code: z
    .string()
    .trim()
    // Supabase email OTP length is configurable (6–10 digits); accept any of them.
    .regex(/^\d{6,10}$/, { error: "Enter the numeric code from your email." }),
});

/**
 * Step 2 — verify the one-time code and start a session. On success this redirects
 * to the dashboard; on failure it returns to the code step with an error.
 */
export async function verifyLoginCode(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = CodeSchema.safeParse({
    email: formData.get("email"),
    code: formData.get("code"),
  });

  if (!parsed.success) {
    return {
      status: "sent",
      email: String(formData.get("email") ?? ""),
      message: parsed.error.issues[0]?.message ?? "Enter the code from your email.",
    };
  }

  const { ok } = await auth.verifyCode(parsed.data.email, parsed.data.code);
  if (!ok) {
    return {
      status: "sent",
      email: parsed.data.email,
      message: "That code is invalid or expired. Request a fresh one if needed.",
    };
  }

  // Session cookies are set by verifyCode; go to the app.
  redirect("/dashboard");
}
