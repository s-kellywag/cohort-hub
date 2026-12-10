import assert from "node:assert/strict";
import { test } from "node:test";
import {
  csvCell,
  csvFileName,
  daysLeft,
  disabledOptionIds,
  formatClosing,
  isoToZonedWallClock,
  isRequired,
  isVisible,
  layoutSurvey,
  moveId,
  normalizeSelection,
  openProblems,
  parseAnswersPayload,
  percent,
  questionLabels,
  questionMap,
  resolveRule,
  safeZone,
  savedMessage,
  surveyBanner,
  surveyCsv,
  surveyPhase,
  tallyQuestion,
  talliesFromCounts,
  toCsv,
  toggleOption,
  toRpcAnswers,
  validateAnswers,
  visibleQuestionIds,
  zonedWallClockToIso,
  type AnswerRow,
  type Answers,
  type QuestionKind,
  type SurveyQuestion,
} from "./surveys.ts";

process.env.TZ = "UTC";

// --- fixture: a cut-down "Committees" survey (spec §7) ----------------------

let pos = 0;
function q(
  id: string,
  kind: QuestionKind,
  extra: Partial<SurveyQuestion> = {},
  options: [string, string, boolean?][] = [],
): SurveyQuestion {
  pos += 1;
  return {
    id,
    position: pos,
    group_label: null,
    kind,
    prompt: `Prompt ${id}`,
    help: null,
    required: false,
    show_if_question_id: null,
    show_if_option_ids: null,
    required_if_question_id: null,
    required_if_option_ids: null,
    options: options.map(([oid, label, exclusive], i) => ({
      id: oid,
      label,
      exclusive: Boolean(exclusive),
      position: i,
    })),
    ...extra,
  };
}

const Q1 = q("q1", "open_text", { required: true });
const Q2 = q("q2", "text");
const Q3 = q("q3", "multi_select", { required: true }, [
  ["know", "Knowledge Sharing"],
  ["lead", "Leadership and Growth"],
  ["social", "Social"],
  ["another", "Another committee I would suggest"],
  ["none", "None of these appeal to me right now", true],
]);
const anyButNone = ["know", "lead", "social", "another"];
const Q4a = q("q4a", "open_text", {
  group_label: "Your committee ideas",
  show_if_question_id: "q3",
  show_if_option_ids: anyButNone,
  required_if_question_id: "q3",
  required_if_option_ids: ["another"],
});
const Q4b = q("q4b", "open_text", {
  group_label: "Your committee ideas",
  show_if_question_id: "q3",
  show_if_option_ids: anyButNone,
});
const Q5 = q("q5", "single_select", { required: true }, [
  ["yes", "Yes"],
  ["maybe", "Maybe"],
  ["no", "No"],
]);
const Q6a = q(
  "q6a",
  "single_select",
  {
    group_label: "How you'd help",
    required: true,
    show_if_question_id: "q5",
    show_if_option_ids: ["yes", "maybe"],
  },
  [
    ["lt2", "<2h"],
    ["2to5", "2–5h"],
    ["gt5", ">5h"],
  ],
);
// Depends on Q6a — hidden whenever Q6a is hidden (chain).
const Q6b = q("q6b", "open_text", {
  group_label: "How you'd help",
  show_if_question_id: "q6a",
  show_if_option_ids: ["gt5"],
});
const Q7 = q("q7", "open_text");

const SURVEY = [Q1, Q2, Q3, Q4a, Q4b, Q5, Q6a, Q6b, Q7];
const byId = questionMap(SURVEY);

function sel(...ids: string[]) {
  return { optionIds: ids, text: null };
}
function txt(text: string) {
  return { optionIds: [], text };
}

// --- show-if -----------------------------------------------------------------

test("a question without show-if is always visible", () => {
  assert.equal(isVisible(Q1, {}, byId), true);
  assert.equal(isVisible(Q2, {}, byId), true);
});

test("show-if: hidden until the referenced answer includes any listed option", () => {
  assert.equal(isVisible(Q4a, {}, byId), false);
  assert.equal(isVisible(Q4a, { q3: sel("none") }, byId), false);
  assert.equal(isVisible(Q4a, { q3: sel("social") }, byId), true);
  assert.equal(isVisible(Q4a, { q3: sel("know", "another") }, byId), true);
});

test("show-if chains: a child of a hidden question is hidden", () => {
  // Q6a would be answered >5h, but Q5 = No hides Q6a, so Q6b is hidden too.
  const answers: Answers = { q5: sel("no"), q6a: sel("gt5") };
  assert.equal(isVisible(Q6a, answers, byId), false);
  assert.equal(isVisible(Q6b, answers, byId), false);
  const shown: Answers = { q5: sel("yes"), q6a: sel("gt5") };
  assert.equal(isVisible(Q6b, shown, byId), true);
});

test("show-if: a cycle hides rather than loops", () => {
  const a = q("ca", "single_select", { show_if_question_id: "cb", show_if_option_ids: ["b1"] }, [["a1", "A"]]);
  const b = q("cb", "single_select", { show_if_question_id: "ca", show_if_option_ids: ["a1"] }, [["b1", "B"]]);
  const m = questionMap([a, b]);
  assert.equal(isVisible(a, { ca: sel("a1"), cb: sel("b1") }, m), false);
});

test("show-if pointing at a deleted question is ignored", () => {
  const orphan = q("orph", "open_text", { show_if_question_id: "gone", show_if_option_ids: ["x"] });
  assert.equal(isVisible(orphan, {}, questionMap([orphan])), true);
});

test("visibleQuestionIds lists shown questions incl. context blocks", () => {
  const ids = visibleQuestionIds(SURVEY, { q3: sel("none"), q5: sel("maybe") });
  assert.ok(ids.has("q2"));
  assert.ok(!ids.has("q4a"));
  assert.ok(ids.has("q6a"));
  assert.ok(!ids.has("q6b"));
});

// --- required / required-if --------------------------------------------------

test("required-if: Committee 1 is required only when 'Another' is ticked", () => {
  assert.equal(isRequired(Q4a, { q3: sel("social") }, byId), false);
  assert.equal(isRequired(Q4a, { q3: sel("social", "another") }, byId), true);
  // Hidden → never required, even with required: true.
  assert.equal(isRequired(Q6a, { q5: sel("no") }, byId), false);
  assert.equal(isRequired(Q6a, { q5: sel("yes") }, byId), true);
});

test("context blocks are never required", () => {
  const block = q("blk", "text", { required: true });
  assert.equal(isRequired(block, {}, questionMap([block])), false);
});

// --- exclusive options ------------------------------------------------------

test("ticking an exclusive option clears the others", () => {
  assert.deepEqual(toggleOption(Q3, ["know", "social"], "none", true), ["none"]);
});

test("ticking a normal option drops a ticked exclusive one", () => {
  assert.deepEqual(toggleOption(Q3, ["none"], "social", true), ["social"]);
});

test("toggleOption keeps option order and unticks", () => {
  assert.deepEqual(toggleOption(Q3, ["social"], "know", true), ["know", "social"]);
  assert.deepEqual(toggleOption(Q3, ["know", "social"], "know", false), ["social"]);
});

test("single select keeps exactly one option", () => {
  assert.deepEqual(toggleOption(Q5, ["yes"], "no", true), ["no"]);
  assert.deepEqual(toggleOption(Q5, ["no"], "no", false), []);
});

test("toggleOption ignores unknown options", () => {
  assert.deepEqual(toggleOption(Q3, ["know"], "bogus", true), ["know"]);
});

test("disabledOptionIds disables the rest while an exclusive option is ticked", () => {
  assert.deepEqual([...disabledOptionIds(Q3, ["none"])].sort(), ["another", "know", "lead", "social"]);
  assert.equal(disabledOptionIds(Q3, ["know"]).size, 0);
  assert.equal(disabledOptionIds(Q5, ["yes"]).size, 0);
});

test("normalizeSelection drops unknown/duplicate ids and applies the exclusive rule", () => {
  assert.deepEqual(normalizeSelection(Q3, ["social", "bogus", "know", "social"]), ["know", "social"]);
  assert.deepEqual(normalizeSelection(Q3, ["know", "none", "social"]), ["none"]);
  // Single select is not trimmed here (validation reports it).
  assert.deepEqual(normalizeSelection(Q5, ["no", "yes"]), ["yes", "no"]);
});

// --- validation ---------------------------------------------------------------

const validBase: Answers = {
  q1: txt("More cross-module projects"),
  q3: sel("social"),
  q5: sel("no"),
};

test("a complete submission validates", () => {
  const r = validateAnswers(SURVEY, validBase);
  assert.equal(r.ok, true);
  assert.deepEqual(r.errors, {});
});

test("missing required answers are reported per question", () => {
  const r = validateAnswers(SURVEY, {});
  assert.equal(r.ok, false);
  assert.equal(r.errors.q1, "Please answer this question.");
  assert.equal(r.errors.q3, "Please choose an option.");
  assert.equal(r.errors.q5, "Please choose an option.");
  assert.equal(r.errors.q6a, undefined, "hidden question is not required");
});

test("whitespace-only text does not satisfy required", () => {
  const r = validateAnswers(SURVEY, { ...validBase, q1: txt("   ") });
  assert.equal(r.errors.q1, "Please answer this question.");
});

test("required-if is enforced in validation", () => {
  const r = validateAnswers(SURVEY, { ...validBase, q3: sel("another") });
  assert.equal(r.errors.q4a, "Please answer this question.");
  const ok = validateAnswers(SURVEY, { ...validBase, q3: sel("another"), q4a: txt("Alumni mentoring") });
  assert.equal(ok.ok, true);
});

test("hidden questions' answers are discarded (Q5 Yes → No drops the Q6 answers)", () => {
  const r = validateAnswers(SURVEY, {
    ...validBase,
    q5: sel("no"),
    q6a: sel("gt5"),
    q6b: txt("Lots of experience"),
  });
  assert.equal(r.ok, true);
  assert.equal(r.answers.q6a, undefined);
  assert.equal(r.answers.q6b, undefined);
  assert.deepEqual(r.answers.q5, sel("no"));
});

test("hidden answers are discarded through a chain", () => {
  const r = validateAnswers(SURVEY, {
    ...validBase,
    q5: sel("yes"),
    q6a: sel("lt2"),
    q6b: txt("Should be dropped — Q6a is not >5h"),
  });
  assert.equal(r.answers.q6b, undefined);
  assert.deepEqual(r.answers.q6a, sel("lt2"));
});

test("exclusive answers are normalized before visibility is computed", () => {
  // "none" + "social" submitted → "none" only → Q4 hidden → its answer dropped.
  const r = validateAnswers(SURVEY, { ...validBase, q3: sel("social", "none"), q4b: txt("x") });
  assert.deepEqual(r.answers.q3, sel("none"));
  assert.equal(r.answers.q4b, undefined);
});

test("single select with two options is an error", () => {
  const r = validateAnswers(SURVEY, { ...validBase, q5: sel("yes", "no") });
  assert.equal(r.errors.q5, "Choose one option.");
});

test("text answers are trimmed and over-long ones rejected", () => {
  const r = validateAnswers(SURVEY, { ...validBase, q7: txt("  Lisbon  ") });
  assert.deepEqual(r.answers.q7, txt("Lisbon"));
  const long = validateAnswers(SURVEY, { ...validBase, q7: txt("x".repeat(4001)) });
  assert.match(long.errors.q7, /4000/);
});

test("answers to context blocks and unknown questions are ignored", () => {
  const r = validateAnswers(SURVEY, { ...validBase, q2: txt("nope"), zzz: txt("nope") });
  assert.equal(r.answers.q2, undefined);
  assert.equal(r.answers.zzz, undefined);
});

test("parseAnswersPayload is defensive", () => {
  assert.equal(parseAnswersPayload("not json"), null);
  assert.equal(parseAnswersPayload("[]"), null);
  assert.deepEqual(parseAnswersPayload('{"a":{"optionIds":["x",3],"text":5},"b":null}'), {
    a: { optionIds: ["x"], text: null },
  });
});

test("toRpcAnswers maps to the RPC shape", () => {
  assert.deepEqual(toRpcAnswers({ q1: txt("hi"), q3: sel("know") }), [
    { question_id: "q1", option_ids: [], text_value: "hi" },
    { question_id: "q3", option_ids: ["know"], text_value: null },
  ]);
});

// --- numbering ------------------------------------------------------------------

test("numbering comes from order: context unnumbered, groups lettered", () => {
  const labels = questionLabels(SURVEY);
  assert.equal(labels.get("q1"), "1");
  assert.equal(labels.has("q2"), false);
  assert.equal(labels.get("q3"), "2");
  assert.equal(labels.get("q4a"), "3a");
  assert.equal(labels.get("q4b"), "3b");
  assert.equal(labels.get("q5"), "4");
  assert.equal(labels.get("q6a"), "5a");
  assert.equal(labels.get("q6b"), "5b");
  assert.equal(labels.get("q7"), "6");
});

test("numbering follows position, not array order, and never repeats", () => {
  const shuffled = [Q7, Q3, Q1, Q6b, Q2, Q5, Q4b, Q6a, Q4a];
  assert.deepEqual(questionLabels(shuffled), questionLabels(SURVEY));
  const nums = [...questionLabels(SURVEY).values()];
  assert.equal(new Set(nums).size, nums.length);
});

test("layoutSurvey groups consecutive questions with the same label", () => {
  const blocks = layoutSurvey(SURVEY);
  assert.deepEqual(
    blocks.map((b) => b.type),
    ["question", "context", "question", "group", "question", "group", "question"],
  );
  const g = blocks[3];
  assert.ok(g.type === "group");
  assert.equal(g.label, "Your committee ideas");
  assert.deepEqual(g.items.map((i) => i.label), ["3a", "3b"]);
});

test("the same group label separated by another question starts a new group", () => {
  const a = q("ga", "open_text", { group_label: "G" });
  const b = q("gb", "open_text");
  const c = q("gc", "open_text", { group_label: "G" });
  assert.deepEqual([...questionLabels([a, b, c]).values()], ["1a", "2", "3a"]);
});

test("a context block inside a group is not lettered", () => {
  const a = q("ia", "text", { group_label: "G" });
  const b = q("ib", "open_text", { group_label: "G" });
  const blocks = layoutSurvey([a, b]);
  assert.ok(blocks[0].type === "group");
  assert.deepEqual(blocks[0].items.map((i) => i.label), [null, "1a"]);
});

// --- rule editing ----------------------------------------------------------------

test("resolveRule derives the question from the ticked options", () => {
  assert.deepEqual(resolveRule(SURVEY, Q4a, ["know", "social"]), {
    ok: true,
    questionId: "q3",
    optionIds: ["know", "social"],
  });
  assert.deepEqual(resolveRule(SURVEY, Q4a, []), { ok: true, questionId: null, optionIds: null });
});

test("resolveRule refuses mixed questions, later questions and self-reference", () => {
  assert.equal(resolveRule(SURVEY, Q7, ["know", "yes"]).ok, false);
  assert.equal(resolveRule(SURVEY, Q3, ["yes"]).ok, false, "Q5 is after Q3");
  assert.equal(resolveRule(SURVEY, Q5, ["yes"]).ok, false, "self");
  assert.equal(resolveRule(SURVEY, Q7, ["bogus"]).ok, false);
});

test("moveId swaps neighbors and ignores out-of-range moves", () => {
  assert.deepEqual(moveId(["a", "b", "c"], "b", "up"), ["b", "a", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "b", "down"), ["a", "c", "b"]);
  assert.deepEqual(moveId(["a", "b", "c"], "a", "up"), ["a", "b", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "c", "down"), ["a", "b", "c"]);
});

// --- tallies -----------------------------------------------------------------------

const rows: AnswerRow[] = [
  { member_id: "m1", question_id: "q3", option_ids: ["know", "social"], text_value: null },
  { member_id: "m2", question_id: "q3", option_ids: ["social"], text_value: null },
  { member_id: "m3", question_id: "q3", option_ids: ["none"], text_value: null },
  { member_id: "m4", question_id: "q3", option_ids: null, text_value: null },
  { member_id: "m1", question_id: "q1", option_ids: null, text_value: "Hello, world" },
];

test("tallyQuestion counts per option against members who answered", () => {
  const t = tallyQuestion(Q3, rows);
  assert.equal(t.answered, 3);
  const by = Object.fromEntries(t.options.map((o) => [o.optionId, [o.count, o.percent]]));
  assert.deepEqual(by.know, [1, 33]);
  assert.deepEqual(by.social, [2, 67]);
  assert.deepEqual(by.none, [1, 33]);
  assert.deepEqual(by.lead, [0, 0]);
  assert.deepEqual(t.options.map((o) => o.optionId), ["know", "lead", "social", "another", "none"]);
});

test("percent handles zero respondents", () => {
  assert.equal(percent(0, 0), 0);
  assert.equal(percent(1, 3), 33);
});

test("talliesFromCounts reads the aggregate view (select questions only)", () => {
  const t = talliesFromCounts(SURVEY, [
    { question_id: "q3", option_id: "social", votes: 2, answered: 4 },
    { question_id: "q3", option_id: "know", votes: 1, answered: 4 },
  ]);
  assert.equal(t.has("q1"), false);
  const q3 = t.get("q3")!;
  assert.equal(q3.answered, 4);
  assert.equal(q3.options.find((o) => o.optionId === "social")!.percent, 50);
  assert.equal(q3.options.find((o) => o.optionId === "lead")!.count, 0);
  assert.equal(t.get("q5")!.answered, 0);
});

// --- CSV ---------------------------------------------------------------------------

test("csvCell quotes commas, quotes and newlines", () => {
  assert.equal(csvCell("plain"), "plain");
  assert.equal(csvCell("a,b"), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell("line1\nline2"), '"line1\nline2"');
  assert.equal(csvCell("cr\rhere"), '"cr\rhere"');
  assert.equal(csvCell(null), "");
  assert.equal(csvCell(3), "3");
});

test("csvCell guards against formula injection", () => {
  assert.equal(csvCell("=HYPERLINK(\"x\")"), '"\'=HYPERLINK(""x"")"');
  assert.equal(csvCell("+1"), "'+1");
  assert.equal(csvCell("-2"), "'-2");
  assert.equal(csvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(csvCell("\tx"), "'\tx");
  assert.equal(csvCell("a=b"), "a=b", "only a leading character triggers the guard");
});

test("toCsv joins with CRLF and ends with a newline", () => {
  assert.equal(toCsv([["a", "b"], ["c,d", "e"]]), 'a,b\r\n"c,d",e\r\n');
});

test("surveyCsv writes one row per respondent with labeled columns", () => {
  const csv = surveyCsv(
    [Q1, Q2, Q3],
    [
      { memberId: "m1", name: "Alex Example", email: "alex.example@example.edu", submittedAt: "2026-10-21T10:00:00.000Z", updatedAt: "2026-10-22T10:00:00.000Z" },
      { memberId: "m2", name: "Sam Sample", email: "sam.sample@example.edu", submittedAt: "2026-10-21T11:00:00.000Z", updatedAt: "2026-10-21T11:00:00.000Z" },
    ],
    rows,
  );
  const lines = csv.trimEnd().split("\r\n");
  assert.equal(lines.length, 3);
  assert.equal(lines[0], "Name,Email,Submitted (UTC),Last updated (UTC),1. Prompt q1,2. Prompt q3");
  assert.equal(
    lines[1],
    'Alex Example,alex.example@example.edu,2026-10-21T10:00:00.000Z,2026-10-22T10:00:00.000Z,"Hello, world",Knowledge Sharing; Social',
  );
  assert.equal(lines[2], "Sam Sample,sam.sample@example.edu,2026-10-21T11:00:00.000Z,2026-10-21T11:00:00.000Z,,Social");
});

test("csvFileName slugs the title", () => {
  assert.equal(csvFileName("Committees — 2026!", "2026-10-30T12:00:00Z"), "committees-2026-2026-10-30.csv");
  assert.equal(csvFileName("!!!", "2026-10-30T12:00:00Z"), "survey-2026-10-30.csv");
});

// --- lifecycle + notices --------------------------------------------------------------

const NOW = Date.parse("2026-10-20T12:00:00Z");

test("surveyPhase: open closes automatically at closes_at", () => {
  assert.equal(surveyPhase({ status: "draft", closes_at: null }, NOW), "draft");
  assert.equal(surveyPhase({ status: "open", closes_at: "2026-10-21T00:00:00Z" }, NOW), "open");
  assert.equal(surveyPhase({ status: "open", closes_at: "2026-10-20T12:00:00Z" }, NOW), "closed");
  assert.equal(surveyPhase({ status: "closed", closes_at: "2027-01-01T00:00:00Z" }, NOW), "closed");
});

test("daysLeft rounds up and is 0 once closed", () => {
  assert.equal(daysLeft("2026-10-20T13:00:00Z", NOW), 1);
  assert.equal(daysLeft("2026-10-23T12:00:00Z", NOW), 3);
  assert.equal(daysLeft("2026-10-23T12:00:01Z", NOW), 4);
  assert.equal(daysLeft("2026-10-20T11:00:00Z", NOW), 0);
});

test("surveyBanner: new survey, then 'closes in N days' in the last 3 days, none once responded", () => {
  const s = { title: "Committees", closes_at: "2026-10-30T12:00:00Z" };
  assert.deepEqual(surveyBanner(s, false, NOW, "Oct 30"), {
    tone: "new",
    text: "New survey: Committees — closes Oct 30",
  });
  const soon = { title: "Committees", closes_at: "2026-10-22T12:00:00Z" };
  assert.deepEqual(surveyBanner(soon, false, NOW, "Oct 22"), {
    tone: "closing",
    text: "Committees: closes in 2 days (Oct 22)",
  });
  const last = { title: "Committees", closes_at: "2026-10-20T18:00:00Z" };
  assert.equal(surveyBanner(last, false, NOW, "today")!.text, "Committees: closes in 1 day (today)");
  assert.equal(surveyBanner(s, true, NOW, "Oct 30"), null);
  assert.equal(surveyBanner({ title: "x", closes_at: "2026-10-19T00:00:00Z" }, false, NOW, "-"), null);
});

test("openProblems: a well-formed survey with a future closing time is ready", () => {
  assert.deepEqual(openProblems(SURVEY, "2026-10-30T12:00:00Z", NOW), []);
});

test("openProblems lists what blocks opening", () => {
  const lonely = q("lonely", "single_select", {}, [["only", "Only"]]);
  const broken = q("broken", "open_text", { show_if_question_id: "q3", show_if_option_ids: ["gone"] });
  const p = openProblems([Q2, lonely, broken], null, NOW);
  assert.ok(p.includes("Set a closing date and time."));
  assert.ok(p.includes("Question 1 needs at least two options."));
  assert.ok(p.some((x) => /Question 2: its show-if rule is broken/.test(x)));
  assert.deepEqual(openProblems([Q2], "2026-10-01T00:00:00Z", NOW), [
    "The closing time is in the past.",
    "Add at least one question.",
  ]);
});

test("savedMessage matches spec §6", () => {
  assert.equal(savedMessage("Oct 30"), "Saved. You can change your answers until Oct 30.");
});

// --- time zones ----------------------------------------------------------------------------

test("zonedWallClockToIso converts the admin's wall clock to UTC (DST-aware)", () => {
  // Paris is UTC+2 until 25 Oct 2026, UTC+1 after.
  assert.equal(zonedWallClockToIso("2026-10-20T23:59", "Europe/Paris"), "2026-10-20T21:59:00.000Z");
  assert.equal(zonedWallClockToIso("2026-10-30T23:59", "Europe/Paris"), "2026-10-30T22:59:00.000Z");
  assert.equal(zonedWallClockToIso("2026-10-30T23:59", "America/Sao_Paulo"), "2026-10-31T02:59:00.000Z");
  assert.equal(zonedWallClockToIso("2026-10-30T23:59", "UTC"), "2026-10-30T23:59:00.000Z");
  assert.equal(zonedWallClockToIso("garbage", "UTC"), null);
  assert.equal(zonedWallClockToIso("2026-13-01T00:00", "UTC"), null);
});

test("isoToZonedWallClock round-trips", () => {
  const iso = zonedWallClockToIso("2026-11-02T09:30", "Asia/Singapore")!;
  assert.equal(isoToZonedWallClock(iso, "Asia/Singapore"), "2026-11-02T09:30");
  assert.equal(isoToZonedWallClock("2026-10-20T21:59:00.000Z", "Europe/Paris"), "2026-10-20T23:59");
});

test("formatClosing is US English and names the zone", () => {
  assert.equal(
    formatClosing("2026-10-30T22:59:00.000Z", "Europe/Paris"),
    "Fri, Oct 30, 2026, 11:59 PM (Europe/Paris)",
  );
  assert.equal(formatClosing("2026-10-30T22:59:00.000Z", "America/New_York"), "Fri, Oct 30, 2026, 6:59 PM (America/New York)");
});

test("safeZone falls back for missing or unknown zones", () => {
  assert.equal(safeZone(null), "UTC");
  assert.equal(safeZone("Not/AZone", "Europe/Paris"), "Europe/Paris");
  assert.equal(safeZone("Asia/Dubai"), "Asia/Dubai");
});
