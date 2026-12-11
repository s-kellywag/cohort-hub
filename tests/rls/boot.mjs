// An in-memory Postgres (PGlite) with small stand-ins for Supabase's auth and
// storage schemas, so the real migrations can be applied and their access
// rules checked without Docker, a network or any keys.
import { PGlite } from "@electric-sql/pglite";
import { citext } from "@electric-sql/pglite/contrib/citext";
import fs from "node:fs";

export const STUB = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users(id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text,
  email text, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz default now(),
  updated_at timestamptz default now(), email_confirmed_at timestamptz, last_sign_in_at timestamptz,
  encrypted_password text, confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
create table auth.identities(id uuid primary key, user_id uuid references auth.users (id), provider_id text, identity_data jsonb,
  provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'sub', '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select current_user::text $$;
create schema storage;
create table storage.buckets(id text primary key, name text, public boolean);
create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, owner uuid);
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
`;

/** Every migration in supabase/migrations, in file-name order. */
export function migrationFiles() {
  const dir = new URL("../../supabase/migrations/", import.meta.url).pathname;
  return fs.readdirSync(dir).filter((f) => f.endsWith(".sql")).sort().map((f) => dir + f);
}

export async function boot(files) {
  const db = new PGlite({ extensions: { citext } });
  await db.exec(STUB);
  for (const f of files) {
    try {
      await db.exec(fs.readFileSync(f, "utf8"));
    } catch (e) {
      console.error("FAILED in", f, ":", e.message);
      process.exit(2);
    }
  }
  return db;
}

// Run a query as a signed-in user (null = anon), inside a rolled-back transaction.
export async function as(db, uid, sql, params = []) {
  await db.exec("begin");
  try {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [uid ? JSON.stringify({ sub: uid, role: "authenticated" }) : ""]);
    await db.exec(uid ? "set local role authenticated" : "set local role anon");
    return (await db.query(sql, params)).rows;
  } finally {
    await db.exec("rollback");
  }
}
