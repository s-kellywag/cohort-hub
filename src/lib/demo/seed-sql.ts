/**
 * Turn the demo cohort into SQL for a local Supabase (`supabase db reset`).
 * Pure function, no imports beyond the cohort builder, so both the generator
 * script and the unit tests can call it.
 *
 * Ids: "@member:01" becomes md5('cohort-hub:member:01')::uuid, which is
 * stable across runs and identical to the in-memory store's ids. Cohorts are
 * the exception: the first migration already created one (code 'main') with a
 * random id that existing rows point at, so the seed renames it and refers to
 * cohorts by code ("@cohort:north" becomes a lookup on cohorts.code).
 */
import { buildDemoCohort, type DemoRow, type DemoTables, type DemoValue } from "./cohort.ts";

/** Insert order respects foreign keys. */
export const SEED_ORDER = [
  "cohorts", "allowlist", "members", "app_config", "feature_flags", "key_dates",
  "events", "residentials", "stays", "residential_events", "rsvps",
  "topics", "votes", "comments", "admin_meetings",
  "announcements", "announcement_comments", "notifications",
  "surveys", "survey_questions", "survey_options", "survey_responses", "survey_answers",
  "subjects", "exchange_boxes", "exchange_experts", "exchange_attendees", "exchange_sessions", "exchange_dates",
  "exchange_session_rsvps", "groups", "group_members", "group_subjects", "member_sections", "class_days",
  "switch_requests", "timeslot_polls", "resources", "feedback",
];

/** Columns that live outside the table (auth.users) or are set in a later step. */
const SKIP: Record<string, string[]> = {
  allowlist: ["invited_by"],
  members: ["last_sign_in_at"],
  cohorts: ["id"],
  exchange_sessions: ["confirmed_date_id"],
};

/** Upsert targets for tables a migration already seeds. */
const CONFLICT: Record<string, string> = {
  cohorts: "(code) do update set name = excluded.name, badge = excluded.badge, sort_order = excluded.sort_order",
  app_config: "(cohort_id, key) do update set value = excluded.value",
  feature_flags: "(cohort_id, key) do update set enabled = excluded.enabled",
  members: "(id) do update set name = excluded.name, timezone = excluded.timezone, home_city = excluded.home_city, work_start = excluded.work_start, work_end = excluded.work_end, calendar_token = excluded.calendar_token, created_at = excluded.created_at, cohort_id = excluded.cohort_id, is_owner = excluded.is_owner, whatsapp = excluded.whatsapp, whatsapp_scope = excluded.whatsapp_scope, whatsapp_cohorts = excluded.whatsapp_cohorts",
};

const FAR_CLOSE = "2999-01-01T00:00:00.000Z";

export const ref = (key: string) =>
  key.startsWith("@cohort:")
    ? `(select id from public.cohorts where code = '${key.slice("@cohort:".length).replace(/'/g, "''")}')`
    : `md5('cohort-hub:${key.slice(1)}')::uuid`;
const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;

export function sqlValue(v: DemoValue): string {
  if (v === null) return "null";
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) {
    if (v.length === 0) return "'{}'";
    const items = v as DemoValue[];
    const isRef = items.every((x) => typeof x === "string" && x.startsWith("@"));
    return `array[${items.map((x) => sqlValue(x)).join(", ")}]${isRef ? "::uuid[]" : "::text[]"}`;
  }
  return v.startsWith("@") ? ref(v) : quote(v);
}

export function insertSql(table: string, rows: DemoRow[]): string {
  if (rows.length === 0) return "";
  const skip = new Set(SKIP[table] ?? []);
  const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].filter((c) => !skip.has(c));
  const values = rows.map((r) => `  (${cols.map((c) => sqlValue((r[c] ?? null) as DemoValue)).join(", ")})`);
  const conflict = CONFLICT[table] ? `\non conflict ${CONFLICT[table]}` : "";
  return `insert into public.${table} (${cols.join(", ")}) values\n${values.join(",\n")}${conflict};\n`;
}

/** Auth users (+ email identities) so members can sign in on the local stack. */
function authSql(t: DemoTables): string {
  const users = t.members.map((m) => {
    const id = ref(String(m.id));
    const last = m.last_sign_in_at ? quote(String(m.last_sign_in_at)) : "null";
    return `  (repeat('0', 32)::uuid, ${id}, 'authenticated', 'authenticated', ${quote(String(m.email))}, '', now(), ${last}, '{"provider":"email","providers":["email"]}', '{}', ${quote(String(m.created_at))}, now(), '', '', '', '')`;
  });
  const identities = t.members.map((m) => {
    const id = ref(String(m.id));
    return `  (gen_random_uuid(), ${id}, ${id}::text, jsonb_build_object('sub', ${id}::text, 'email', ${quote(String(m.email))}, 'email_verified', true), 'email', now(), now(), now())`;
  });
  return [
    "-- Auth users for the demo members. The on_auth_user_created trigger turns each",
    "-- allowlisted address into a public.members row.",
    "insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, last_sign_in_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change) values",
    users.join(",\n") + ";",
    "",
    "insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at) values",
    identities.join(",\n") + ";",
    "",
  ].join("\n");
}

export function buildSeedSql(today: Date = new Date()): string {
  const t = buildDemoCohort(today);
  const out: string[] = [
    "-- ============================================================================",
    "-- Cohort Hub demo seed. GENERATED by scripts/make-demo-cohort.mjs; do not edit.",
    `-- Dates are relative to the day it was generated (${today.toISOString().slice(0, 10)}).`,
    "-- Re-run `npm run demo:seed` to move them to today. Invented people only, all on",
    "-- the reserved domain cohort.example (RFC 2606).",
    "-- ============================================================================",
    "",
    "begin;",
    "",
  ];
  for (const table of SEED_ORDER) {
    const rows = t[table] ?? [];
    if (table === "cohorts" && rows.length) {
      // The migrations created the first cohort as 'main'; it becomes the demo's first cohort.
      out.push(`update public.cohorts set code = ${sqlValue(rows[0].code)} where code = 'main' and not exists (select 1 from public.cohorts where code = ${sqlValue(rows[0].code)});\n`);
    }
    if (table === "members") {
      out.push(authSql(t));
    }
    if (table === "topics") {
      // Votes are only accepted while voting is open (enforce_voting_open trigger):
      // insert every topic open, then close the resolved ones after the votes.
      out.push(insertSql(table, rows.map((r) => ({ ...r, voting_open: true }))));
      continue;
    }
    if (table === "surveys") {
      // Answers are only accepted while a survey is open (enforce_survey_open):
      // insert closed surveys as open until tomorrow, close them after the answers.
      out.push(insertSql(table, rows.map((r) => (r.status === "closed" ? { ...r, status: "open", closes_at: FAR_CLOSE } : r))));
      continue;
    }
    if (table === "survey_responses") {
      // Answers are accepted only from a signed-in member who can see the survey
      // (survey_accepting checks the cohort). The seed has no signed-in user, so
      // the open-survey triggers are paused for these two inserts.
      out.push("alter table public.survey_responses disable trigger enforce_survey_open_responses;");
      out.push("alter table public.survey_answers disable trigger enforce_survey_open_answers;\n");
    }
    out.push(insertSql(table, rows));
    if (table === "survey_answers") {
      out.push("alter table public.survey_responses enable trigger enforce_survey_open_responses;");
      out.push("alter table public.survey_answers enable trigger enforce_survey_open_answers;\n");
    }
  }
  for (const s of t.surveys.filter((r) => r.status === "closed")) {
    out.push(`update public.surveys set status = 'closed', closes_at = ${sqlValue(s.closes_at)} where id = ${ref(String(s.id))};\n`);
  }
  // allowlist.invited_by points at auth.users, which exist only after the step above.
  const byInviter = new Map<string, string[]>();
  for (const a of t.allowlist) {
    if (!a.invited_by) continue;
    const k = String(a.invited_by);
    byInviter.set(k, [...(byInviter.get(k) ?? []), String(a.email)]);
  }
  for (const [inviter, emails] of byInviter) {
    out.push(`update public.allowlist set invited_by = ${ref(inviter)} where email in (${emails.map(quote).join(", ")});\n`);
  }
  const closed = t.topics.filter((r) => r.voting_open === false).map((r) => ref(String(r.id)));
  if (closed.length) out.push(`update public.topics set voting_open = false where id in (${closed.join(", ")});\n`);
  for (const s of t.exchange_sessions) {
    if (s.confirmed_date_id) {
      out.push(`update public.exchange_sessions set confirmed_date_id = ${ref(String(s.confirmed_date_id))} where id = ${ref(String(s.id))};\n`);
    }
  }
  out.push("commit;", "");
  return out.join("\n");
}
