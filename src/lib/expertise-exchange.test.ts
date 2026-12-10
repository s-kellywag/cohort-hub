import assert from "node:assert/strict";
import { test } from "node:test";
import {
  displayName,
  exchangeSessionEventId,
  exchangeSessionUid,
  formatDateForViewer,
  groupBySubject,
  iconForBox,
  isValidCohortEmail,
  isValidWhatsappUrl,
  isSessionVotingClosed,
  missingLinkNotice,
  partitionSessionRecipients,
  platformLabel,
  selectWinningSlot,
  sessionModeLabel,
  sessionPhase,
  splitSessionTimeline,
  splitTopics,
  wallClockToUtc,
  zoneOffsetMs,
  type SlotCandidate,
} from "./expertise-exchange.ts";
import { ALLOWED_EMAIL_DOMAIN } from "./email-domain.ts";

// ---- displayName (§4.1) ----

test("displayName: first + last initial", () => {
  assert.equal(displayName("jane.doe@cohort.example"), "Jane D.");
});

test("displayName: hyphenated first part is capitalized per segment", () => {
  assert.equal(displayName("jean-luc.picard@cohort.example"), "Jean-Luc P.");
});

test("displayName: uses the LAST dot-part for the initial", () => {
  assert.equal(displayName("anna.maria.rossi@cohort.example"), "Anna R.");
});

test("displayName: single-part local has no initial", () => {
  assert.equal(displayName("madonna@cohort.example"), "Madonna");
});

test("displayName: handles empty/garbage gracefully", () => {
  assert.equal(displayName(""), "");
  assert.equal(displayName("plainstring"), "Plainstring");
});

// ---- isValidCohortEmail (§4.1) ----

// Test data uses a reserved domain (RFC 2606), injected in place of the real one.
const D = "cohort.example";

test("isValidCohortEmail: accepts well-formed addresses", () => {
  assert.ok(isValidCohortEmail("jane.doe@cohort.example", D));
  assert.ok(isValidCohortEmail("jean-luc.picard@cohort.example", D));
  assert.ok(isValidCohortEmail("anna.maria.rossi@cohort.example", D));
  assert.ok(isValidCohortEmail("o'brien.smith@cohort.example", D)); // apostrophe allowed
  assert.ok(isValidCohortEmail("a1.b2@cohort.example", D)); // digits allowed inside parts
});

test("isValidCohortEmail: lowercases before testing", () => {
  assert.ok(isValidCohortEmail("Jane.Doe@COHORT.example", D));
});

test("isValidCohortEmail: rejects malformed addresses", () => {
  assert.ok(!isValidCohortEmail("janedoe@cohort.example", D)); // needs ≥2 dot-parts
  assert.ok(!isValidCohortEmail("jane.doe@other.example", D)); // wrong domain
  assert.ok(!isValidCohortEmail("1jane.doe@cohort.example", D)); // part must start [a-z]
  assert.ok(!isValidCohortEmail(".doe@cohort.example", D)); // empty first part
  assert.ok(!isValidCohortEmail("jane.@cohort.example", D)); // empty second part
  assert.ok(!isValidCohortEmail("jane.doe@cohort.example.evil.test", D)); // trailing junk
  assert.ok(!isValidCohortEmail("", D));
});

// ---- zoneOffsetMs (§4.3 helper) ----

const HOUR = 60 * 60 * 1000;

test("zoneOffsetMs: Paris is +1h (CET) in winter, +2h (CEST) in summer", () => {
  assert.equal(zoneOffsetMs(new Date("2026-01-15T12:00:00Z"), "Europe/Paris"), 1 * HOUR);
  assert.equal(zoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "Europe/Paris"), 2 * HOUR);
});

test("zoneOffsetMs: UTC zone is zero", () => {
  assert.equal(zoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "UTC"), 0);
});

test("zoneOffsetMs: negative for zones behind UTC", () => {
  // New York in summer is EDT = UTC-4.
  assert.equal(zoneOffsetMs(new Date("2026-07-15T12:00:00Z"), "America/New_York"), -4 * HOUR);
});

// ---- wallClockToUtc (§4.3) ----

test("wallClockToUtc: 14:00 in Singapore -> 06:00Z (SGT is UTC+8)", () => {
  assert.equal(
    wallClockToUtc("2026-09-15T14:00", "Asia/Singapore").toISOString(),
    "2026-09-15T06:00:00.000Z",
  );
});

test("wallClockToUtc: DST-safe — summer Paris wall clock uses +2h", () => {
  // 14:00 CEST -> 12:00Z
  assert.equal(
    wallClockToUtc("2026-07-15T14:00", "Europe/Paris").toISOString(),
    "2026-07-15T12:00:00.000Z",
  );
});

test("wallClockToUtc: DST-safe — winter Paris wall clock uses +1h", () => {
  // 14:00 CET -> 13:00Z
  assert.equal(
    wallClockToUtc("2026-01-15T14:00", "Europe/Paris").toISOString(),
    "2026-01-15T13:00:00.000Z",
  );
});

test("wallClockToUtc: accepts an optional seconds component", () => {
  assert.equal(
    wallClockToUtc("2026-09-15T14:00:30", "UTC").toISOString(),
    "2026-09-15T14:00:30.000Z",
  );
});

test("wallClockToUtc: throws on unparseable input", () => {
  assert.throws(() => wallClockToUtc("not-a-date", "UTC"));
});

// ---- formatDateForViewer (§4.4) ----

test("formatDateForViewer: viewer in Paris gets no Paris sub-line", () => {
  const r = formatDateForViewer("2026-07-15T12:00:00Z", "Europe/Paris", "Europe/Paris");
  assert.ok(r.primary.includes("(your time)"));
  assert.ok(r.primary.includes("14:00")); // 12:00Z -> 14:00 CEST
  assert.equal(r.sub, null);
});

test("formatDateForViewer: labels Paris CEST in summer (bug fix)", () => {
  // Viewer in New York; instant 16:00Z summer -> Paris 18:00 CEST, NY 12:00.
  const r = formatDateForViewer("2026-07-15T16:00:00Z", "America/New_York", "America/New_York");
  assert.ok(r.primary.includes("12:00")); // your time (NY)
  assert.ok(r.sub);
  assert.ok(r.sub!.includes("18:00 CEST in Paris"));
  assert.ok(!r.sub!.includes("CET ")); // must not mislabel as CET in summer
});

test("formatDateForViewer: labels Paris CET in winter", () => {
  // Winter instant 17:00Z -> Paris 18:00 CET, NY 12:00 (EST).
  const r = formatDateForViewer("2026-01-15T17:00:00Z", "America/New_York", "America/New_York");
  assert.ok(r.sub!.includes("18:00 CET in Paris"));
  assert.ok(!r.sub!.includes("CEST"));
});

test("formatDateForViewer: adds proposer's zone when it differs from viewer and Paris", () => {
  // Viewer NY, proposed from Singapore, summer instant 16:00Z.
  // Paris 18:00 CEST; Singapore 00:00 (next day).
  const r = formatDateForViewer("2026-07-15T16:00:00Z", "America/New_York", "Asia/Singapore");
  assert.ok(r.sub!.includes("CEST in Paris"));
  assert.ok(r.sub!.includes("in Singapore"));
  assert.ok(r.sub!.includes(" · ")); // both parts joined
});

test("formatDateForViewer: no proposer line when proposer zone equals viewer zone", () => {
  const r = formatDateForViewer("2026-07-15T16:00:00Z", "America/New_York", "America/New_York");
  assert.ok(!r.sub!.includes("in New York"));
});

test("formatDateForViewer: no proposer line when proposer zone is Paris", () => {
  // Viewer NY, proposed from Paris -> only the Paris CET/CEST line, no duplicate.
  const r = formatDateForViewer("2026-07-15T16:00:00Z", "America/New_York", "Europe/Paris");
  assert.ok(r.sub!.includes("in Paris"));
  assert.equal(r.sub!.includes(" · "), false);
});

// ---- iconForBox (§4.6) ----

test("iconForBox: squads always get the books icon", () => {
  assert.equal(iconForBox("Anything at all", "squad"), "📚");
  assert.equal(iconForBox("Banking", "squad"), "📚");
});

test("iconForBox: keyword matches from the §4.6 mapping", () => {
  assert.equal(iconForBox("Governance & Regulations / Legal", "expertise"), "⚖️");
  assert.equal(iconForBox("Investment Finance / Private Equity", "expertise"), "📈");
  assert.equal(iconForBox("Banking Industry", "expertise"), "🏦");
  assert.equal(iconForBox("Business Venture / Entrepreneurs", "expertise"), "🚀");
  assert.equal(iconForBox("Medical / Pharma", "expertise"), "🩺");
  assert.equal(iconForBox("Marketing", "expertise"), "📣");
  assert.equal(iconForBox("Politics & Government", "expertise"), "🏛️");
  assert.equal(iconForBox("Data & AI", "expertise"), "💻");
  assert.equal(iconForBox("Real Estate", "expertise"), "🏠");
  assert.equal(iconForBox("Energy & Climate", "expertise"), "⚡");
  assert.equal(iconForBox("Education", "expertise"), "🎓");
  assert.equal(iconForBox("HR & Talent", "expertise"), "👥");
  assert.equal(iconForBox("Supply & Logistics", "expertise"), "🚚");
  assert.equal(iconForBox("Consulting & Strategy", "expertise"), "🧭");
  assert.equal(iconForBox("Luxury & Fashion", "expertise"), "🛍️");
  assert.equal(iconForBox("Food & Agriculture", "expertise"), "🌾");
  assert.equal(iconForBox("Insurance & Risk", "expertise"), "🛡️");
  assert.equal(iconForBox("Media & Film", "expertise"), "🎬");
});

test("iconForBox: default lightbulb when nothing matches", () => {
  assert.equal(iconForBox("Underwater Basket Weaving", "expertise"), "💡");
});

test("iconForBox: first match wins in §4.6 order", () => {
  // 'finance' (📈) precedes 'bank' (🏦); a name with both resolves to finance.
  assert.equal(iconForBox("Finance & Banking", "expertise"), "📈");
  // 'governance' (⚖️) precedes 'government' (🏛️); 'governance' wins.
  assert.equal(iconForBox("Corporate Governance", "expertise"), "⚖️");
});

test("iconForBox: matching is case-insensitive", () => {
  assert.equal(iconForBox("BANKING", "expertise"), "🏦");
});

// ---- platformLabel ----

test("platformLabel maps known platforms and falls back", () => {
  assert.equal(platformLabel("teams"), "Microsoft Teams");
  assert.equal(platformLabel("zoom"), "Zoom");
  assert.equal(platformLabel("other"), "Other");
  assert.equal(platformLabel("nonsense"), "meeting");
});

// ---- selectWinningSlot (ranked timeslot voting) ----

const T1 = "2026-08-01T10:00:00Z";
const T2 = "2026-08-02T10:00:00Z";
const T3 = "2026-08-03T10:00:00Z";

function slot(dateId: string, startsAt: string, preferences: number[], withdrawn = false): SlotCandidate {
  return { dateId, startsAt, preferences, withdrawn };
}

test("selectWinningSlot: no candidates → null winner, empty ranking", () => {
  const r = selectWinningSlot([]);
  assert.equal(r.winnerId, null);
  assert.deepEqual(r.ranked, []);
});

test("selectWinningSlot: all withdrawn → null winner but still tallied", () => {
  const r = selectWinningSlot([slot("a", T1, [2, 2], true), slot("b", T2, [2], true)]);
  assert.equal(r.winnerId, null);
  assert.equal(r.ranked.length, 2);
  assert.ok(r.ranked.every((t) => t.withdrawn));
});

test("selectWinningSlot: single eligible candidate wins", () => {
  const r = selectWinningSlot([slot("a", T1, [1])]);
  assert.equal(r.winnerId, "a");
});

test("selectWinningSlot: highest score wins", () => {
  // a: 2+2 = 4, b: 2+1 = 3
  const r = selectWinningSlot([slot("a", T1, [2, 2]), slot("b", T2, [2, 1])]);
  assert.equal(r.winnerId, "a");
});

test("selectWinningSlot: score tie broken by most who can attend", () => {
  // both score 4 — a via 2+2 (2 attendable), b via 2+1+1 (3 attendable) → b wins
  const r = selectWinningSlot([slot("a", T1, [2, 2]), slot("b", T2, [2, 1, 1])]);
  assert.equal(r.winnerId, "b");
});

test("selectWinningSlot: score + attendable tie broken by fewest vetoes", () => {
  // a: [2,1,0] score 3, attendable 2, veto 1 ; b: [1,1,1] score 3, attendable 3
  // attendable differs (b higher) → b wins; make attendable equal to test veto:
  // a: [2,1,0] score 3 attendable 2 veto 1 ; c: [2,1] score 3 attendable 2 veto 0 → c wins
  const r = selectWinningSlot([slot("a", T1, [2, 1, 0]), slot("c", T2, [2, 1])]);
  assert.equal(r.winnerId, "c");
});

test("selectWinningSlot: veto is distinct from abstain (a ⛔ lowers attendable/veto, not just absent)", () => {
  const r = selectWinningSlot([slot("a", T1, [2, 0])]);
  const a = r.ranked[0];
  assert.equal(a.score, 2);
  assert.equal(a.attendableCount, 1);
  assert.equal(a.vetoCount, 1);
  assert.equal(a.voteCount, 2);
});

test("selectWinningSlot: full tie broken by earliest start then dateId", () => {
  // identical votes → earliest startsAt wins
  const r = selectWinningSlot([slot("late", T3, [2]), slot("early", T1, [2])]);
  assert.equal(r.winnerId, "early");
  // identical votes AND identical time → smallest dateId wins
  const r2 = selectWinningSlot([slot("b", T1, [2]), slot("a", T1, [2])]);
  assert.equal(r2.winnerId, "a");
});

test("selectWinningSlot: withdrawn candidate never wins and sorts last", () => {
  const r = selectWinningSlot([slot("w", T1, [2, 2, 2], true), slot("live", T2, [1])]);
  assert.equal(r.winnerId, "live");
  assert.equal(r.ranked[r.ranked.length - 1].dateId, "w");
});

test("selectWinningSlot: monotonicity — adding a ⭐ never lowers a slot's rank", () => {
  const before = selectWinningSlot([slot("a", T1, [1, 1]), slot("b", T2, [2, 1])]);
  assert.equal(before.winnerId, "b");
  // Add a ⭐ to a → a now scores 2+1+1 = 4, tying/exceeding b's 3 → a must not rank worse.
  const after = selectWinningSlot([slot("a", T1, [2, 1, 1]), slot("b", T2, [2, 1])]);
  assert.equal(after.winnerId, "a");
});

test("selectWinningSlot: out-of-domain preferences are clamped, not trusted", () => {
  // 5 and -1 clamp to 2 and 0 respectively.
  const r = selectWinningSlot([slot("a", T1, [5, -1])]);
  assert.equal(r.ranked[0].score, 2);
  assert.equal(r.ranked[0].yesCount, 1);
  assert.equal(r.ranked[0].vetoCount, 1);
});

// ---- sessionPhase (v4 §5.1) ----

const NOW = Date.parse("2026-07-25T12:00:00Z");
const PAST = "2026-07-24T12:00:00Z";
const FUTURE = "2026-07-26T12:00:00Z";

test("sessionPhase: confirmed session in the future is scheduled", () => {
  assert.equal(sessionPhase({ status: "confirmed", starts_at: FUTURE }, NOW), "scheduled");
});

test("sessionPhase: confirmed session in the past is completed", () => {
  assert.equal(sessionPhase({ status: "confirmed", starts_at: PAST }, NOW), "completed");
});

test("sessionPhase: cancelled wins regardless of when it was due", () => {
  assert.equal(sessionPhase({ status: "cancelled", starts_at: FUTURE }, NOW), "cancelled");
  assert.equal(sessionPhase({ status: "cancelled", starts_at: PAST }, NOW), "cancelled");
  assert.equal(sessionPhase({ status: "cancelled", starts_at: null }, NOW), "cancelled");
});

test("sessionPhase: no confirmed start yet → still voting", () => {
  assert.equal(sessionPhase({ status: "confirmed", starts_at: null }, NOW), "voting");
  assert.equal(sessionPhase({ status: "confirmed" }, NOW), "voting");
  assert.equal(sessionPhase({}, NOW), "voting");
  assert.equal(sessionPhase({ starts_at: "" }, NOW), "voting");
});

test("sessionPhase: unparseable start is treated as no start (voting), not completed", () => {
  assert.equal(sessionPhase({ status: "confirmed", starts_at: "not-a-date" }, NOW), "voting");
});

test("sessionPhase: a start exactly at now is still scheduled (in progress, not past)", () => {
  assert.equal(sessionPhase({ status: "confirmed", starts_at: "2026-07-25T12:00:00Z" }, NOW), "scheduled");
});

test("sessionPhase: the same session flips scheduled → completed as time passes", () => {
  const s = { status: "confirmed" as const, starts_at: "2026-07-25T18:00:00Z" };
  assert.equal(sessionPhase(s, NOW), "scheduled");
  assert.equal(sessionPhase(s, Date.parse("2026-07-25T19:00:00Z")), "completed");
});

// ---- isSessionVotingClosed (v4 — regression: voting must stay open) ----

test("isSessionVotingClosed: an open voting session (confirmed, no slot) is NOT closed", () => {
  // Regression: v4 creates a voting session with status 'confirmed' and no
  // confirmed_date_id. Gating on status alone rejected every vote.
  assert.equal(isSessionVotingClosed({ status: "confirmed", confirmed_date_id: null }), false);
  assert.equal(isSessionVotingClosed({ status: "confirmed" }), false);
});

test("isSessionVotingClosed: a scheduled session (confirmed WITH a slot) is closed", () => {
  assert.equal(isSessionVotingClosed({ status: "confirmed", confirmed_date_id: "d1" }), true);
});

test("isSessionVotingClosed: a cancelled session is not closed (re-bookable → votes reopen)", () => {
  assert.equal(isSessionVotingClosed({ status: "cancelled", confirmed_date_id: "d1" }), false);
  assert.equal(isSessionVotingClosed({ status: "cancelled", confirmed_date_id: null }), false);
});

test("isSessionVotingClosed: a missing session is not closed", () => {
  assert.equal(isSessionVotingClosed(null), false);
  assert.equal(isSessionVotingClosed(undefined), false);
});

// ---- splitTopics (v4 §7) ----

const ME = "me-id";
const OTHER = "other-id";

test("splitTopics: following, expert, both → mine; neither → browse", () => {
  const following = { id: "f", followers: [{ member_id: ME }], experts: [] };
  const expert = { id: "e", followers: [], experts: [{ member_id: ME }] };
  const both = { id: "b", followers: [{ member_id: ME }], experts: [{ member_id: ME }] };
  const neither = { id: "n", followers: [{ member_id: OTHER }], experts: [{ member_id: OTHER }] };
  const { mine, browse } = splitTopics([following, expert, both, neither], ME);
  assert.deepEqual(mine.map((b) => b.id), ["f", "e", "b"]);
  assert.deepEqual(browse.map((b) => b.id), ["n"]);
});

test("splitTopics: a topic you created is mine even before you follow it", () => {
  const { mine, browse } = splitTopics(
    [
      { id: "created", created_by: ME, followers: [], experts: [] },
      { id: "theirs", created_by: OTHER, followers: [], experts: [] },
      { id: "seeded", created_by: null, followers: [], experts: [] },
    ],
    ME,
  );
  assert.deepEqual(mine.map((b) => b.id), ["created"]);
  assert.deepEqual(browse.map((b) => b.id), ["theirs", "seeded"]);
});

test("splitTopics: accepts bare member ids as well as join rows", () => {
  const { mine, browse } = splitTopics(
    [{ id: "a", followers: [ME] }, { id: "b", experts: [ME] }, { id: "c", followers: [OTHER] }],
    ME,
  );
  assert.deepEqual(mine.map((b) => b.id), ["a", "b"]);
  assert.deepEqual(browse.map((b) => b.id), ["c"]);
});

test("splitTopics: missing/null membership lists are not mine", () => {
  const { mine, browse } = splitTopics([{ id: "a" }, { id: "b", followers: null, experts: null }], ME);
  assert.deepEqual(mine, []);
  assert.equal(browse.length, 2);
});

test("splitTopics: no viewer id → everything browses", () => {
  const boxes = [{ id: "a", followers: [{ member_id: ME }] }];
  assert.deepEqual(splitTopics(boxes, null).mine, []);
  assert.equal(splitTopics(boxes, null).browse.length, 1);
  assert.equal(splitTopics(boxes, "").browse.length, 1);
});

test("splitTopics: empty input and preserved input order", () => {
  assert.deepEqual(splitTopics([], ME), { mine: [], browse: [] });
  const boxes = [
    { id: "1", followers: [ME] },
    { id: "2", followers: [OTHER] },
    { id: "3", followers: [ME] },
    { id: "4", followers: [OTHER] },
  ];
  const { mine, browse } = splitTopics(boxes, ME);
  assert.deepEqual(mine.map((b) => b.id), ["1", "3"]);
  assert.deepEqual(browse.map((b) => b.id), ["2", "4"]);
});

// ---- groupBySubject (v4 §7) ----

test("groupBySubject: buckets by subject_id, alphabetical by label", () => {
  const groups = groupBySubject([
    { id: "1", subject_id: "s-fin", subjectName: "Finance" },
    { id: "2", subject_id: "s-acc", subjectName: "Accounting" },
    { id: "3", subject_id: "s-fin", subjectName: "Finance" },
  ]);
  assert.deepEqual(groups.map((g) => g.label), ["Accounting", "Finance"]);
  assert.deepEqual(groups[1].boxes.map((b) => b.id), ["1", "3"]); // input order within a group
});

test("groupBySubject: unfiled topics land in an 'Other' bucket that sorts last", () => {
  const groups = groupBySubject([
    { id: "1", subject_id: null, subjectName: null },
    { id: "2", subject_id: "s-zoo", subjectName: "Zoology" },
    { id: "3" },
  ]);
  assert.deepEqual(groups.map((g) => g.label), ["Zoology", "Other"]);
  const other = groups[1];
  assert.equal(other.subjectId, null);
  assert.deepEqual(other.boxes.map((b) => b.id), ["1", "3"]);
});

test("groupBySubject: a later row supplies the subject name the first one lacked", () => {
  const groups = groupBySubject([
    { id: "1", subject_id: "s-fin", subjectName: null },
    { id: "2", subject_id: "s-fin", subjectName: "Finance" },
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].label, "Finance");
  assert.equal(groups[0].subjectId, "s-fin");
});

test("groupBySubject: empty input → no groups", () => {
  assert.deepEqual(groupBySubject([]), []);
});

// ---- isValidWhatsappUrl (v4 §6 setBoxWhatsapp) ----

test("isValidWhatsappUrl: accepts a WhatsApp group invite", () => {
  assert.ok(isValidWhatsappUrl("https://chat.whatsapp.com/AbCdEf1234567890"));
  assert.ok(isValidWhatsappUrl("  https://chat.whatsapp.com/AbCdEf1234567890  ")); // trimmed
});

test("isValidWhatsappUrl: accepts any other https link (Signal and other chat invites)", () => {
  assert.ok(isValidWhatsappUrl("https://signal.group/#abc"));
  assert.ok(isValidWhatsappUrl("https://t.me/joinchat/xyz"));
});

test("isValidWhatsappUrl: rejects non-https schemes", () => {
  assert.ok(!isValidWhatsappUrl("http://chat.whatsapp.com/AbCdEf"));
  assert.ok(!isValidWhatsappUrl("whatsapp://chat?code=AbCdEf"));
  assert.ok(!isValidWhatsappUrl("javascript:alert(1)"));
});

test("isValidWhatsappUrl: rejects empty and unparseable input", () => {
  assert.ok(!isValidWhatsappUrl(""));
  assert.ok(!isValidWhatsappUrl("   "));
  assert.ok(!isValidWhatsappUrl("chat.whatsapp.com/AbCdEf")); // no scheme
  assert.ok(!isValidWhatsappUrl("not a url at all"));
  assert.ok(!isValidWhatsappUrl("https://")); // no host
});

// ---- splitSessionTimeline (v4 Phase A §8 — the session timeline) ----

// NOW / PAST / FUTURE are declared with the sessionPhase tests above.
const EARLIER_PAST = "2026-06-01T10:00:00Z";
const LATER = "2026-08-30T10:00:00Z";

test("splitSessionTimeline: scheduled and voting sessions stay live, completed collapse", () => {
  const { live, past: done } = splitSessionTimeline(
    [
      { id: "done", status: "confirmed", starts_at: PAST },
      { id: "next", status: "confirmed", starts_at: FUTURE },
      { id: "voting", status: "confirmed", starts_at: null },
    ],
    NOW,
  );
  assert.deepEqual(live.map((s) => s.id), ["next", "voting"]);
  assert.deepEqual(done.map((s) => s.id), ["done"]);
});

test("splitSessionTimeline: live sorts soonest-first with un-dated sessions last", () => {
  const { live } = splitSessionTimeline(
    [
      { id: "voting", status: "confirmed", starts_at: null },
      { id: "later", status: "confirmed", starts_at: LATER },
      { id: "soon", status: "confirmed", starts_at: FUTURE },
    ],
    NOW,
  );
  assert.deepEqual(live.map((s) => s.id), ["soon", "later", "voting"]);
});

test("splitSessionTimeline: past sorts most recent first", () => {
  const { past: done } = splitSessionTimeline(
    [
      { id: "older", status: "confirmed", starts_at: EARLIER_PAST },
      { id: "newer", status: "confirmed", starts_at: PAST },
    ],
    NOW,
  );
  assert.deepEqual(done.map((s) => s.id), ["newer", "older"]);
});

test("splitSessionTimeline: a cancellation stays live until its slot passes", () => {
  const { live, past: done } = splitSessionTimeline(
    [
      { id: "cancelled-upcoming", status: "cancelled", starts_at: FUTURE },
      { id: "cancelled-gone", status: "cancelled", starts_at: PAST },
      { id: "cancelled-undated", status: "cancelled", starts_at: null },
    ],
    NOW,
  );
  // Still re-bookable → live. Already behind us → collapsed.
  assert.deepEqual(live.map((s) => s.id), ["cancelled-upcoming", "cancelled-undated"]);
  assert.deepEqual(done.map((s) => s.id), ["cancelled-gone"]);
});

test("splitSessionTimeline: ties break on id so the order is total", () => {
  const { live } = splitSessionTimeline(
    [
      { id: "b", status: "confirmed", starts_at: FUTURE },
      { id: "a", status: "confirmed", starts_at: FUTURE },
    ],
    NOW,
  );
  assert.deepEqual(live.map((s) => s.id), ["a", "b"]);
});

test("splitSessionTimeline: an unparseable start is treated as still voting", () => {
  const { live, past: done } = splitSessionTimeline(
    [{ id: "junk", status: "confirmed", starts_at: "not-a-date" }],
    NOW,
  );
  assert.deepEqual(live.map((s) => s.id), ["junk"]);
  assert.deepEqual(done, []);
});

test("splitSessionTimeline: empty / null input → two empty halves", () => {
  assert.deepEqual(splitSessionTimeline([], NOW), { live: [], past: [] });
  assert.deepEqual(splitSessionTimeline(null, NOW), { live: [], past: [] });
});

// ---- missingLinkNotice (v4 §6 — link is optional now) ----

test("missingLinkNotice: nudges when a future session has neither link nor location", () => {
  assert.equal(
    missingLinkNotice({ hasLink: false, hasLocation: false, startsAt: FUTURE, nowMs: NOW }),
    "No joining link yet — add one before it starts.",
  );
});

test("missingLinkNotice: silent when there's a link or an in-person location", () => {
  assert.equal(
    missingLinkNotice({ hasLink: true, hasLocation: false, startsAt: FUTURE, nowMs: NOW }),
    null,
  );
  assert.equal(
    missingLinkNotice({ hasLink: false, hasLocation: true, startsAt: FUTURE, nowMs: NOW }),
    null,
  );
});

test("missingLinkNotice: silent for a past (logged) session — it'll never need a link", () => {
  assert.equal(
    missingLinkNotice({ hasLink: false, hasLocation: false, startsAt: PAST, nowMs: NOW }),
    null,
  );
});

test("missingLinkNotice: silent while the session is still gathering dates", () => {
  assert.equal(
    missingLinkNotice({ hasLink: false, hasLocation: false, startsAt: null, nowMs: NOW }),
    null,
  );
  assert.equal(
    missingLinkNotice({ hasLink: false, hasLocation: false, startsAt: "junk", nowMs: NOW }),
    null,
  );
});

// ---- session identity + mode labels (v4 §9) ----

test("exchangeSessionUid / exchangeSessionEventId key on the session, not the box", () => {
  assert.equal(exchangeSessionUid("sess-1"), "exchange-session-sess-1@cohort-hub");
  assert.equal(exchangeSessionEventId("sess-1"), "exchange:sess-1");
});

test("sessionModeLabel: known modes, unknown falls back", () => {
  assert.equal(sessionModeLabel("voted"), "Vote on dates");
  assert.equal(sessionModeLabel("fixed"), "Set a fixed time");
  assert.equal(sessionModeLabel("logged"), "Log a past session");
  assert.equal(sessionModeLabel("nonsense"), "Session");
});

// ---- partitionSessionRecipients (v4 §6 — invite vs notify) ----

test("partitionSessionRecipients: experts ∪ RSVPs get the invite, other followers get the notice", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: ["expert-1"],
    rsvps: ["rsvp-1", "rsvp-2"],
    followers: ["follower-1", "follower-2"],
  });
  assert.deepEqual(invite, ["expert-1", "rsvp-1", "rsvp-2"]);
  assert.deepEqual(notify, ["follower-1", "follower-2"]);
});

test("partitionSessionRecipients: an expert who also RSVP'd is invited once", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: ["a", "b"],
    rsvps: ["b", "c"],
    followers: [],
  });
  assert.deepEqual(invite, ["a", "b", "c"]);
  assert.deepEqual(notify, []);
});

test("partitionSessionRecipients: a follower who is also an expert gets the invite, not the notice", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: ["a"],
    rsvps: [],
    followers: ["a", "b"],
  });
  assert.deepEqual(invite, ["a"]);
  assert.deepEqual(notify, ["b"]);
});

test("partitionSessionRecipients: a follower who RSVP'd gets the invite, not the notice", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: [],
    rsvps: ["b"],
    followers: ["a", "b"],
  });
  assert.deepEqual(invite, ["b"]);
  assert.deepEqual(notify, ["a"]);
});

test("partitionSessionRecipients: accepts join rows as well as bare ids", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: [{ member_id: "a" }],
    rsvps: [{ member_id: "b" }, "a"],
    followers: [{ member_id: "c" }, { member_id: "a" }],
  });
  assert.deepEqual(invite, ["a", "b"]);
  assert.deepEqual(notify, ["c"]);
});

test("partitionSessionRecipients: dedupes repeats inside one list", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: ["a", "a"],
    rsvps: ["b", "b"],
    followers: ["c", "c"],
  });
  assert.deepEqual(invite, ["a", "b"]);
  assert.deepEqual(notify, ["c"]);
});

test("partitionSessionRecipients: empty / missing / null-bearing inputs yield empty lists", () => {
  assert.deepEqual(partitionSessionRecipients({}), { invite: [], notify: [] });
  assert.deepEqual(partitionSessionRecipients({ experts: [], rsvps: [], followers: [] }), {
    invite: [],
    notify: [],
  });
  assert.deepEqual(
    partitionSessionRecipients({
      experts: null,
      rsvps: [null, undefined, { member_id: null }],
      followers: undefined,
    }),
    { invite: [], notify: [] },
  );
});

test("partitionSessionRecipients: preserves input order (experts first, then RSVPs)", () => {
  const { invite, notify } = partitionSessionRecipients({
    experts: ["z", "m"],
    rsvps: ["y", "a"],
    followers: ["q", "b"],
  });
  assert.deepEqual(invite, ["z", "m", "y", "a"]);
  assert.deepEqual(notify, ["q", "b"]);
});

test("partitionSessionRecipients: followers-only topic invites nobody but notifies everyone", () => {
  const { invite, notify } = partitionSessionRecipients({ followers: ["a", "b"] });
  assert.deepEqual(invite, []);
  assert.deepEqual(notify, ["a", "b"]);
});

test("isValidCohortEmail: defaults to the production domain", () => {
  assert.ok(isValidCohortEmail(`student.one@${ALLOWED_EMAIL_DOMAIN}`));
  assert.ok(!isValidCohortEmail("student.one@another-school.test"));
});
