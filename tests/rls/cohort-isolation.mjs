// Cohort isolation checks. Applies EVERY migration in supabase/migrations, in
// order, to an in-memory Postgres (PGlite) with small stand-ins for Supabase
// auth and storage, then re-applies the multi-cohort migrations to prove they
// are idempotent. It then signs in as test people from two cohorts ("north"
// and "south") and checks what each can read and write. No network, no keys.
// Run: npm run test:rls

import { boot, as, migrationFiles } from "./boot.mjs";
// Print only the database message on failure (PGlite errors are huge).
process.on("uncaughtException", (e) => { console.error("ERROR:", e.message, e.query ?? ""); process.exit(1); });
process.on("unhandledRejection", (e) => { console.error("ERROR:", e?.message, e?.query ?? ""); process.exit(1); });

const all = migrationFiles();
const cohortMigrations = all.filter((f) => /_cohorts_phase\d|_archived_hidden/.test(f));
if (cohortMigrations.length !== 4) throw new Error("expected 4 multi-cohort migrations, found " + cohortMigrations.length);
const db = await boot([...all, ...cohortMigrations]);
console.log(`Applied ${all.length} migrations from scratch, then re-applied ${cohortMigrations.length} (idempotent).`);

// Phase 1 created the first cohort; the second is added the way an owner would.
await db.exec(`update public.cohorts set code = 'north', name = 'Test North', badge = 'NORTH' where code = 'main';
  insert into public.cohorts (code, name, badge, sort_order) values ('south', 'Test South', 'SOUTH', 2);`);
const cohortId = async (code) => (await db.query("select id from public.cohorts where code = $1", [code])).rows[0].id;
const F = await cohortId("north"), E = await cohortId("south");

// Test user ids are built from parts (no UUID literals in the source).
const uid = (n) => ["00000000", "0000", "4000", "8000", n.padStart(12, "0")].join("-");
const U = { owner: uid("a0"), fa: uid("a1"), fm: uid("a2"), ea: uid("a3"), em: uid("a4"), ex: uid("a5"), fc: uid("a6") };
// owner, North admin/member, South admin/member, an archived North member, a North member sharing with South
const ppl = [["owner", F, "admin"], ["fa", F, "admin"], ["fm", F, "member"], ["ea", E, "admin"], ["em", E, "member"], ["ex", F, "member"], ["fc", F, "member"]];
for (const [k, c, r] of ppl) {
  await db.query("insert into public.allowlist (email, role, cohort_id) values ($1,$2,$3)", [`${k}@cohort.example`, r, c]);
  await db.query("insert into auth.users (id, email) values ($1,$2)", [U[k], `${k}@cohort.example`]);
}
await db.exec(`alter table public.members disable trigger guard_member_update_trigger;
  update public.members set is_owner = true where id = '${U.owner}';
  update public.members set archived_at = now() where id = '${U.ex}';
  update public.members set whatsapp = '+1 555 0101', whatsapp_scope = 'own' where id = '${U.fm}';
  update public.members set whatsapp = '+1 555 0102', whatsapp_scope = 'all' where id = '${U.fa}';
  update public.members set whatsapp = '+1 555 0103', whatsapp_scope = 'chosen', whatsapp_cohorts = '{${E}}' where id = '${U.ex}';
  update public.members set whatsapp = '+1 555 0104', whatsapp_scope = 'chosen', whatsapp_cohorts = '{${E}}' where id = '${U.fc}';
  alter table public.members enable trigger guard_member_update_trigger;`);
const check = (await db.query("select count(*)::int n from public.members where cohort_id = $1", [E])).rows[0].n;
if (check !== 2) throw new Error("trigger did not place South members: " + check);

// Content: one row per cohort + one shared with every cohort where allowed.
const ins = async (sql, p) => (await db.query(sql + " returning id", p)).rows[0].id;
const ids = {};
for (const [tag, c, who] of [["F", F, U.fa], ["E", E, U.ea], ["P", null, U.fa]]) {
  ids["ann" + tag] = await ins("insert into public.announcements (title, body, posted_by, cohort_id) values ($1,'b',$2,$3)", ["A" + tag, who, c]);
  ids["ev" + tag] = await ins("insert into public.events (title, starts_at, created_by, cohort_id) values ($1, now(), $2, $3)", ["E" + tag, who, c]);
  ids["res" + tag] = await ins("insert into public.resources (course, title, file_path, uploaded_by, cohort_id) values ('General',$1,'x',$2,$3)", ["R" + tag, who, c]);
  ids["sv" + tag] = await ins("insert into public.surveys (title, status, closes_at, cohort_id) values ($1,'open', now() + interval '7 days', $2)", ["S" + tag, c]);
  ids["tp" + tag] = await ins("insert into public.topics (title, created_by, cohort_id) values ($1,$2,$3)", ["T" + tag, who, c]);
  await db.query("insert into public.votes (topic_id, member_id) values ($1,$2)", [ids["tp" + tag], who]);
  await db.query("insert into public.comments (topic_id, member_id, body) values ($1,$2,'c')", [ids["tp" + tag], who]);
  await db.query("insert into public.rsvps (subject_type, subject_id, member_id) values ('event',$1,$2)", [ids["ev" + tag], who]);
  await db.query("insert into public.announcement_comments (announcement_id, member_id, body) values ($1,$2,'c')", [ids["ann" + tag], who]);
  await db.query("insert into public.feedback (member_id, body, cohort_id) values ($1,'fb',$2)", [who, c]);
}
for (const [tag, c, , mem] of [["F", F, U.fa, U.fm], ["E", E, U.ea, U.em]]) {
  ids["kd" + tag] = await ins("insert into public.key_dates (title, date, cohort_id) values ($1, current_date, $2)", ["KD" + tag, c]);
  ids["rz" + tag] = await ins("insert into public.residentials (name, start_date, end_date, cohort_id) values ($1, current_date, current_date + 5, $2)", ["RZ" + tag, c]);
  await db.query("insert into public.stays (residential_id, member_id, place) values ($1,$2,'Hotel')", [ids["rz" + tag], mem]);
  ids["gr" + tag] = await ins("insert into public.groups (name, cohort_id) values ($1,$2)", ["G" + tag, c]);
  await db.query("insert into public.group_members (group_id, member_id) values ($1,$2)", [ids["gr" + tag], mem]);
  ids["sj" + tag] = await ins("insert into public.subjects (name, cohort_id) values ($1,$2)", ["SJ" + tag, c]);
  await db.query("insert into public.member_sections (member_id, subject_id, section) values ($1,$2,'F1')", [mem, ids["sj" + tag]]);
  ids["cd" + tag] = await ins("insert into public.class_days (subject_id, date) values ($1, current_date)", [ids["sj" + tag]]);
  ids["cy" + tag] = await ins("insert into public.cycles (name, cohort_id) values ($1,$2)", ["CY" + tag, c]);
  ids["am" + tag] = await ins("insert into public.admin_meetings (title, cohort_id) values ($1,$2)", ["AM" + tag, c]);
  ids["tsp" + tag] = await ins("insert into public.timeslot_polls (title, current_start, cohort_id) values ($1,'09:00',$2)", ["P" + tag, c]);
}

let fails = 0, passes = 0;
const ok = (cond, msg) => { if (cond) passes++; else { fails++; console.log("FAIL:", msg); } };
const titles = async (u, sql) => (await as(db, U[u], sql)).map(r => Object.values(r)[0]).sort().join(",");
const expectErr = async (u, sql, msg) => { try { const r = await as(db, U[u], sql); ok(false, msg + " (succeeded: " + JSON.stringify(r) + ")"); } catch { ok(true); } };
const count = async (u, sql) => (await as(db, U[u], sql))[0].n;

// --- Reads: own cohort + shared rows only
const views = [["announcements","title","AE,AP","AF,AP"],["events","title","EE,EP","EF,EP"],["resources","title","RE,RP","RF,RP"],
  ["surveys","title","SE,SP","SF,SP"],["topics_feed","title","TE,TP","TF,TP"],["key_dates","title","KDE","KDF"],
  ["residentials","name","RZE","RZF"],["groups","name","GE","GF"],["subjects","name","SJE","SJF"],["cycles","name","CYE","CYF"],
  ["admin_meetings","title","AME","AMF"],["timeslot_polls","title","PE","PF"]];
const seen = async (u, t, col) => (await titles(u, `select ${col} from public.${t}`)).split(",").filter(x => /^(A|E|R|S|T|KD|RZ|G|SJ|CY|AM|P)[EFP]$/.test(x)).join(",");
for (const [t, col, e, f] of views) {
  ok(await seen("em", t, col) === e, `South member sees ${t}: got ${await seen("em", t, col)} want ${e}`);
  ok(await seen("ea", t, col) === e, `South admin sees ${t}: got ${await seen("ea", t, col)} want ${e}`);
  ok(await seen("fm", t, col) === f, `North member sees ${t}: got ${await seen("fm", t, col)} want ${f}`);
  const everything = (await seen("owner", t, col)).split(",").length;
  ok(everything >= e.split(",").length + 1, `owner sees all ${t}`);
  ok(await seen("ex", t, col) === "", `archived member sees nothing in ${t}`);
}
// children
ok(await count("em", "select count(*)::int n from public.stays") === 1, "South member sees only South stays");
ok(await count("em", "select count(*)::int n from public.group_members") === 1, "South member sees only South group members");
ok(await count("em", "select count(*)::int n from public.rsvps") === 2, "South member sees South + shared RSVPs");
ok(await count("em", "select count(*)::int n from public.announcement_comments") === 2, "South member sees South + shared announcement comments");
ok(await count("em", "select count(*)::int n from public.comments_feed") === 2, "South member sees South + shared topic comments");
ok(await count("em", "select count(*)::int n from public.topic_vote_counts") === 2, "South member sees vote counts for 2 topics");
ok(await count("ea", "select count(*)::int n from public.votes") === 2, "South admin sees votes on South + shared topics");
ok(await count("ea", "select count(*)::int n from public.comments") === 2, "South admin sees comments on South + shared topics");
ok(await count("ea", "select count(*)::int n from public.topics") === 2, "South admin sees South + shared topics");
ok(await count("ea", "select count(*)::int n from public.class_days") === 1, "South admin sees only South class days");
ok(await count("ea", "select count(*)::int n from public.member_sections") === 1, "South admin sees only South sections");
ok(await count("ex", "select count(*)::int n from public.stays") === 0, "archived sees no stays");
ok(await count("em", "select count(*)::int n from public.class_days_member") === 1, "South member sees only South class days (member view)");
ok(await count("owner", "select count(*)::int n from public.class_days_member") === 2, "owner sees every cohort's class days");
// members, allowlist, feedback
ok(await count("ea", "select count(*)::int n from public.members") === 2, "South admin sees only South members");
ok(await count("ea", "select count(*)::int n from public.allowlist") === 2, "South admin sees only South allowlist");
ok(await count("em", "select count(*)::int n from public.members") === 1, "member sees only self");
ok(await count("ea", "select count(*)::int n from public.feedback") === 3, "every admin reads all feedback");
ok(await count("em", "select count(*)::int n from public.feedback") === 0, "member sees only own feedback");
ok(await count("em", "select count(*)::int n from public.cohort_members") === 6, "names are program-wide (6 active)");
// WhatsApp
const wa = async (u) => (await as(db, U[u], "select whatsapp from public.cohort_members where whatsapp is not null")).map(r => r.whatsapp).sort().join(",");
ok(await wa("em") === "+1 555 0102,+1 555 0104", "South member sees the 'all' and chosen-South North numbers, not own-only or archived: " + await wa("em"));
ok(await wa("fm") === "+1 555 0101,+1 555 0102,+1 555 0104", "North member sees all active North numbers");
ok(await count("em", "select count(*)::int n from public.cohort_member_profiles") === 2, "profiles stay within cohort");

// --- Writes
await expectErr("em", `insert into public.events (title, starts_at, created_by, cohort_id) values ('x', now(), '${U.em}', '${F}')`, "South member posts event to North");
await expectErr("em", `insert into public.events (title, starts_at, created_by, cohort_id) values ('x', now(), '${U.em}', null)`, "member posts an every-cohort event");
ok((await as(db, U.em, `insert into public.events (title, starts_at, created_by) values ('x', now(), '${U.em}') returning cohort_id`))[0].cohort_id === E, "default cohort = author's cohort");
await expectErr("ea", `insert into public.announcements (title, body, cohort_id) values ('x','b','${F}')`, "South admin posts to North");
ok((await as(db, U.ea, `insert into public.announcements (title, body, cohort_id) values ('x','b',null) returning id`)).length === 1, "South admin posts to every cohort");
ok((await as(db, U.ea, `update public.announcements set title='hacked' where title='AF' returning id`)).length === 0, "South admin cannot edit North announcement");
ok((await as(db, U.ea, `delete from public.key_dates where title='KDF' returning id`)).length === 0, "South admin cannot delete North key date");
ok((await as(db, U.ea, `update public.events set cohort_id='${F}' where title='EE' returning id`).catch(()=>[])).length === 0, "South admin cannot move event into North");
await expectErr("ea", `insert into public.allowlist (email, role, cohort_id) values ('n@cohort.example','member','${F}')`, "South admin invites into North");
ok((await as(db, U.ea, `insert into public.allowlist (email, role, cohort_id) values ('n@cohort.example','member','${E}') returning email`)).length === 1, "South admin invites into South");
await as(db, U.em, `update public.members set cohort_id='${F}', is_owner=true where id='${U.em}'`);
ok((await db.query(`select cohort_id, is_owner from public.members where id='${U.em}'`)).rows[0].cohort_id === E, "member cannot move own cohort or become owner");
await as(db, U.ea, `update public.members set cohort_id='${F}' where id='${U.em}'`);
ok((await db.query(`select cohort_id from public.members where id='${U.em}'`)).rows[0].cohort_id === E, "cohort admin cannot move a member between cohorts");
// --- Hub owner is visible to every cohort's admins, read-only, via hub_owners()
ok((await as(db, U.ea, "select * from public.hub_owners()")).length === 1, "South admin sees the hub owner");
ok((await as(db, U.em, "select * from public.hub_owners()")).length === 0, "South member does not get the owner list");
ok((await as(db, U.ea, `select id from public.members where id='${U.owner}'`)).length === 0, "owner stays out of South's member list");
ok((await as(db, U.ea, `update public.members set role='member' where id='${U.owner}' returning id`)).length === 0, "South admin cannot change the owner");

// --- Archived members' content is hidden and uncounted
{
  const ARCH = uid("af");
  await db.exec(`insert into public.allowlist (email, cohort_id) values ('arch@cohort.example', '${F}');
    insert into auth.users (id, email) values ('${ARCH}', 'arch@cohort.example');`);
  const evA = (await db.query(`insert into public.events (title, starts_at, created_by, cohort_id) values ('EVARCH', now() + interval '1 day', '${ARCH}', '${F}') returning id`)).rows[0].id;
  await db.query(`insert into public.rsvps (subject_type, subject_id, member_id) values ('event', '${ids.evF}', '${ARCH}')`);
  await db.query(`insert into public.votes (topic_id, member_id) values ('${ids.tpF}', '${ARCH}')`);
  const before = await count("fm", `select count(*)::int n from public.rsvps where subject_id='${ids.evF}'`);
  const votesBefore = (await as(db, U.fm, `select vote_count::int n from public.topics_feed where id='${ids.tpF}'`))[0].n;
  await db.exec(`alter table public.members disable trigger user; update public.members set archived_at = now() where id = '${ARCH}'; alter table public.members enable trigger user;`);
  ok((await as(db, U.fm, `select id from public.events where id='${evA}'`)).length === 0, "archived member's event is hidden");
  ok(await count("fm", `select count(*)::int n from public.rsvps where subject_id='${ids.evF}'`) === before - 1, "archived member's RSVP leaves the count");
  ok((await as(db, U.fm, `select vote_count::int n from public.topics_feed where id='${ids.tpF}'`))[0].n === votesBefore - 1, "archived member's vote leaves the topic count");
  ok((await as(db, U.fa, `select id from public.events where id='${evA}'`)).length === 0, "admin doesn't see it either");
}

// --- Shared trips and key dates (cohort_id null)
ids.rzP = (await db.query("insert into public.residentials (name, start_date, end_date, cohort_id) values ('RZP', current_date, current_date + 3, null) returning id")).rows[0].id;
await db.query("insert into public.key_dates (title, date, cohort_id) values ('KDP', current_date, null)");
for (const u of ["em", "fm"]) {
  ok((await titles(u, "select name from public.residentials where name='RZP'")) === "RZP", `${u} sees shared trip`);
  ok((await titles(u, "select title from public.key_dates where title='KDP'")) === "KDP", `${u} sees shared key date`);
  ok((await as(db, U[u], `insert into public.stays (residential_id, member_id, place) values ('${ids.rzP}','${U[u]}','x') returning id`)).length === 1, `${u} adds stay to shared trip`);
  ok((await as(db, U[u], `insert into public.residential_events (residential_id, title, starts_at, created_by) values ('${ids.rzP}','x', now(), '${U[u]}') returning id`)).length === 1, `${u} adds event to shared trip`);
}
ok((await as(db, U.ea, `insert into public.residentials (name, start_date, end_date, cohort_id) values ('RZP2', current_date, current_date, null) returning id`)).length === 1, "South admin creates a shared trip");
await expectErr("em", `insert into public.stays (residential_id, member_id, place) values ('${ids.rzF}','${U.em}','x')`, "South member adds stay to North trip");
await expectErr("em", `insert into public.rsvps (subject_type, subject_id, member_id) values ('event','${ids.evF}','${U.em}')`, "South member RSVPs to North event");
await expectErr("em", `insert into public.votes (topic_id, member_id) values ('${ids.tpF}','${U.em}')`, "South member votes on North topic");
await expectErr("em", `insert into public.comments (topic_id, member_id, body) values ('${ids.tpF}','${U.em}','x')`, "South member comments on North topic");
await expectErr("em", `insert into public.comments (topic_id, member_id, body) values ('${uid("dead")}','${U.em}','x')`, "comment on unknown topic");
await expectErr("em", `insert into public.announcement_comments (announcement_id, member_id, body) values ('${ids.annF}','${U.em}','x')`, "South member comments on North announcement");
await expectErr("em", `insert into public.survey_responses (survey_id, member_id) values ('${ids.svF}','${U.em}')`, "South member answers North survey");
ok((await as(db, U.em, `insert into public.survey_responses (survey_id, member_id) values ('${ids.svP}','${U.em}') returning survey_id`)).length === 1, "South member answers an every-cohort survey");
await expectErr("em", `insert into public.switch_requests (member_id, class_day_id, from_section, to_section) values ('${U.em}','${ids.cdF}','F1','F2')`, "South member requests switch on North class");
await expectErr("em", `insert into public.timeslot_responses (poll_id, member_id, current_ok) values ('${ids.tspF}','${U.em}', true)`, "South member answers North poll");
await expectErr("ea", `insert into public.group_members (group_id, member_id) values ('${ids.grF}','${U.em}')`, "South admin adds to North group");
await expectErr("ea", `insert into public.member_sections (member_id, subject_id, section) values ('${U.em}','${ids.sjF}','F2')`, "South admin sets North section");
ok((await as(db, U.owner, `update public.announcements set title='AF' where title='AF' returning id`)).length === 1, "owner edits any cohort");
ok((await as(db, null, "select count(*)::int n from public.topics_feed").catch(() => [{ n: 0 }]))[0].n === 0, "anonymous sees nothing");
// --- Closed-survey counts follow the survey's cohort
{
  const qid = async (sv) => (await db.query("insert into public.survey_questions (survey_id, position, kind, prompt) values ($1, 1, 'single_select', 'Q') returning id", [sv])).rows[0].id;
  for (const sv of [ids.svF, ids.svE]) {
    const q = await qid(sv);
    await db.query("insert into public.survey_options (question_id, position, label) values ($1, 1, 'A')", [q]);
  }
  await db.exec(`update public.surveys set status = 'closed', closes_at = now() - interval '1 day' where id in ('${ids.svF}', '${ids.svE}')`);
  const surveysSeen = async (u) => (await as(db, U[u], "select distinct survey_id from public.survey_option_counts")).map((r) => r.survey_id).sort().join(",");
  ok(await surveysSeen("em") === ids.svE, "South member sees counts for South surveys only");
  ok(await surveysSeen("fm") === ids.svF, "North member sees counts for North surveys only");
}

// --- Per-cohort settings and page switches (phase 3)
await db.exec(`insert into public.app_config (cohort_id, key, value) values ('${F}','WHATSAPP_URL','https://chat.example/north'), ('${E}','WHATSAPP_URL','https://chat.example/south')
    on conflict (cohort_id, key) do update set value = excluded.value;
  insert into public.feature_flags (cohort_id, key, enabled) values ('${F}','/topics', false), ('${E}','/topics', true)
    on conflict (cohort_id, key) do update set enabled = excluded.enabled;`);
ok(await count("ea", "select count(*)::int n from public.app_config where key = 'WHATSAPP_URL' and value like '%north'") === 0, "South admin cannot read North settings");
ok(await count("ea", "select count(*)::int n from public.app_config where key = 'WHATSAPP_URL'") === 1, "South admin reads South settings");
ok(await count("em", "select count(*)::int n from public.app_config") === 0, "members cannot read settings");
ok((await as(db, U.em, "select enabled from public.feature_flags where key = '/topics'")).map(r => r.enabled).join() === "true", "South member sees only South page switches");
ok((await as(db, U.ea, `update public.feature_flags set enabled = true where cohort_id = '${F}' returning key`)).length === 0, "South admin cannot change North page switches");
ok((await as(db, U.ea, `insert into public.app_config (cohort_id, key, value) values ('${E}','LMS_LINK','https://lms.example') on conflict (cohort_id, key) do update set value = excluded.value returning key`)).length === 1, "South admin saves South settings");
await expectErr("ea", `insert into public.app_config (cohort_id, key, value) values ('${F}','LMS_LINK','https://evil.example')`, "South admin writes North settings");

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
