// Seed the bootstrap admin into the allowlist so the first person can log in
// as an admin and manage everyone else from the UI.
//
// Usage (after Supabase env vars are set):
//   node --env-file=.env.local scripts/seed-admin.mjs
//
// Reads BOOTSTRAP_ADMIN_EMAIL (the owner's address; never hard-code it here)
// and upserts it into
// `allowlist` with role='admin', status='active'. Idempotent. The address
// must be at ALLOWED_EMAIL_DOMAIN (src/lib/email-domain.ts).

import { createClient } from "@supabase/supabase-js";
import { ALLOWED_EMAIL_DOMAIN, isAllowedDomainEmail } from "../src/lib/email-domain.ts";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? "").trim().toLowerCase();

if (!url || !serviceKey) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}
if (!email) {
  console.error("Missing BOOTSTRAP_ADMIN_EMAIL.");
  process.exit(1);
}
if (!isAllowedDomainEmail(email)) {
  console.error(`Refusing to seed non-@${ALLOWED_EMAIL_DOMAIN} admin: ${email}`);
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { error } = await supabase
  .from("allowlist")
  .upsert({ email, role: "admin", status: "active" }, { onConflict: "email" });

if (error) {
  console.error("Failed to seed admin:", error.message);
  process.exit(1);
}

console.log(`✓ Seeded bootstrap admin on allowlist: ${email}`);
console.log("  They can now request a magic link and will be an admin on first login.");
