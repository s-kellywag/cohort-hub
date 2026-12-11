import "server-only";
import { SITE } from "@/config/site";

/**
 * Centralized, validated access to environment variables.
 *
 * Public vars (NEXT_PUBLIC_*) are inlined by Next at build time and are safe in
 * the browser. Server-only secrets are read lazily and must never be imported
 * into client components — this module is `server-only` to enforce that.
 */

function required(name: string, value: string | undefined): string {
  if (!value || value.trim() === "") {
    throw new Error(
      `Missing required environment variable: ${name}. See .env.example.`,
    );
  }
  return value;
}

// On a Vercel preview (staging) the configured site URL is usually the live
// hub's, so links built from it (invites, calendar feeds) would point at
// production. Use the branch's own URL there instead.
const previewUrl =
  process.env.VERCEL_ENV === "preview" && process.env.VERCEL_BRANCH_URL
    ? `https://${process.env.VERCEL_BRANCH_URL}`
    : null;

/** Public Supabase config — also safe to read in the browser via the helpers below. */
export const publicEnv = {
  siteUrl: previewUrl ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  supabaseAnonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
};

/** Server-only secrets. Throws if accessed without being configured. */
export const serverEnv = {
  get supabaseUrl() {
    return required("NEXT_PUBLIC_SUPABASE_URL", publicEnv.supabaseUrl);
  },
  get supabaseAnonKey() {
    return required("NEXT_PUBLIC_SUPABASE_ANON_KEY", publicEnv.supabaseAnonKey);
  },
  get supabaseServiceRoleKey() {
    return required(
      "SUPABASE_SERVICE_ROLE_KEY",
      process.env.SUPABASE_SERVICE_ROLE_KEY,
    );
  },
  get emailProvider() {
    return (process.env.EMAIL_PROVIDER ?? "console") as "resend" | "console";
  },
  get resendApiKey() {
    return process.env.RESEND_API_KEY ?? "";
  },
  get emailFrom() {
    return process.env.EMAIL_FROM ?? `${SITE.appName} <noreply@cohort.example>`;
  },
  /** Fallbacks for LMS config; the admin-editable app_config table takes precedence. */
  get lmsLinkFallback() {
    return process.env.LMS_LINK ?? "";
  },
  get lmsIcsUrlFallback() {
    return process.env.LMS_ICS_URL ?? "";
  },
};
