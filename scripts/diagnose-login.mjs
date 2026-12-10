// Login diagnostic — figure out why a magic-link email isn't arriving, WITHOUT
// needing to log into the app. Runs the real send path and prints the actual
// Supabase result/error plus config sanity checks.
//
// Usage:
//   node --env-file=.env.local scripts/diagnose-login.mjs [email]
// (defaults to BOOTSTRAP_ADMIN_EMAIL if no email given)

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
const emailProvider = process.env.EMAIL_PROVIDER ?? "console";
const email = (process.argv[2] ?? process.env.BOOTSTRAP_ADMIN_EMAIL ?? "")
  .trim()
  .toLowerCase();

const line = "─".repeat(60);
console.log(line);
console.log("Cohort Hub: login diagnostic");
console.log(line);

if (!url || !anon || !service) {
  console.error("✗ Missing Supabase env vars. Check .env.local.");
  process.exit(1);
}
if (!email) {
  console.error("✗ No email. Pass one: node --env-file=.env.local scripts/diagnose-login.mjs <email>  (or set BOOTSTRAP_ADMIN_EMAIL)");
  process.exit(1);
}

console.log("Config");
console.log("  Supabase URL        :", url);
console.log("  Service-role key    :", service ? "present" : "MISSING");
console.log("  NEXT_PUBLIC_SITE_URL:", siteUrl, /localhost|127\.0\.0\.1/.test(siteUrl) ? "  ⚠️  LOCAL — links will be broken in prod" : "");
console.log("  Magic-link redirect :", `${siteUrl}/auth/confirm`);
console.log("  EMAIL_PROVIDER      :", emailProvider);
console.log("  Testing email       :", email);
console.log(line);

const admin = createClient(url, service, { auth: { persistSession: false } });

// 1. Allowlist
const { data: allow, error: allowErr } = await admin
  .from("allowlist")
  .select("email, status, role")
  .eq("email", email)
  .maybeSingle();
if (allowErr) console.error("  ✗ allowlist query error:", allowErr.message, "(are all migrations applied?)");
console.log("Allowlist:", allow ? `found — status=${allow.status}, role=${allow.role}` : "NOT FOUND (no link will be sent)");

// 2. Member row
const { data: mem } = await admin.from("members").select("id, role").eq("email", email).maybeSingle();
console.log("Member row:", mem ? `exists (role=${mem.role})` : "none (hasn't completed first login)");

// 3. Auth user
try {
  const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  const u = list?.users?.find((x) => (x.email ?? "").toLowerCase() === email);
  console.log("Auth user:", u ? `exists (last sign-in: ${u.last_sign_in_at ?? "never"})` : "none");
} catch (e) {
  console.log("Auth user: could not list —", e.message);
}

console.log(line);

// 4. Real send attempt
if (!allow) {
  console.log("→ Skipping send: email not on allowlist. Add it (Admin page) and re-run.");
  process.exit(0);
}
if (allow.status !== "active") {
  console.log(`→ Skipping send: allowlist status is '${allow.status}', not 'active'.`);
  process.exit(0);
}

console.log("Attempting signInWithOtp (this sends a real email if it succeeds)…");
const anonClient = createClient(url, anon, { auth: { persistSession: false } });
const { error: otpErr } = await anonClient.auth.signInWithOtp({
  email,
  options: { shouldCreateUser: true, emailRedirectTo: `${siteUrl}/auth/confirm` },
});

if (!otpErr) {
  console.log("  ✓ Supabase ACCEPTED the send request.");
  console.log("    If no email arrives, it's Supabase's built-in email being throttled/undelivered.");
  console.log("    Fix: set up custom SMTP (Resend) under Authentication → SMTP Settings. Also check spam.");
} else {
  console.log("  ✗ Supabase REJECTED the send:");
  console.log("    message:", otpErr.message);
  console.log("    status :", otpErr.status ?? "?", " code:", otpErr.code ?? "?");
  const m = otpErr.message.toLowerCase();
  if (m.includes("rate")) console.log("    → Rate limited. Built-in email allows only a few/hour. Set up SMTP (Resend).");
  else if (m.includes("redirect") || m.includes("url")) console.log("    → Redirect URL not allowed. Add it in Authentication → URL Configuration.");
  else if (m.includes("send") || m.includes("smtp")) console.log("    → Email send failed. Set up custom SMTP (Resend).");
}
console.log(line);
