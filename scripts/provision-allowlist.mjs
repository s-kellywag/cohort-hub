// Provision accounts for everyone on the allowlist who doesn't have one yet, so
// they get a `members` row and can be assigned to groups before they ever log
// in. Creating the account does NOT email anyone (email_confirm only); when the
// person later requests a magic link, Supabase signs them into THIS account —
// with their group memberships already attached. Run once after allowlisting a
// cohort, then run the group/section seeds; no need to re-run as people join.
//
// Usage:  node --env-file=.env.local scripts/provision-allowlist.mjs
//   (or)  npm run provision:accounts
//
// Idempotent: people who already have an account are skipped.

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const [{ data: allow, error: allowErr }, { data: members, error: memErr }] = await Promise.all([
  supabase.from("allowlist").select("email").eq("status", "active"),
  supabase.from("members").select("email"),
]);
if (allowErr || memErr) {
  console.error("Query failed:", (allowErr ?? memErr).message);
  process.exit(1);
}

const have = new Set((members ?? []).map((m) => String(m.email).toLowerCase()));
const pending = (allow ?? [])
  .map((a) => String(a.email).toLowerCase())
  .filter((e) => !have.has(e));

console.log(`${allow?.length ?? 0} allowlisted · ${have.size} already have accounts · ${pending.length} to provision.`);

let created = 0;
const failures = [];
for (const email of pending) {
  // email_confirm:true => no invite email is sent; the trigger creates the
  // members row because the allowlist entry is active.
  const { error } = await supabase.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { provisioned: true },
  });
  if (error) {
    // "already registered" just means an auth user exists without a members row;
    // harmless here — flag it rather than failing the run.
    failures.push(`${email}: ${error.message}`);
  } else {
    created += 1;
  }
}

console.log(`✓ Provisioned ${created} account(s).`);
if (failures.length) {
  console.log(`! ${failures.length} not created:`);
  for (const f of failures) console.log("  " + f);
}
console.log("Next: run the group/section seeds once — everyone now has a members row.");
