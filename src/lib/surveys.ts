// Pure logic for one-time surveys. Framework-free
// and server-only-free, so the member form (client), the server actions, the
// admin pages and node:test can all import it.
//
// Covers: show-if / required-if evaluation, the exclusive-option rule, answer
// validation (hidden questions are not required and their answers are
// discarded), numbering computed from order (incl. groups), tallies, the CSV
// formatter, lifecycle phase, and timezone-aware closing-date helpers.

export type QuestionKind = "text" | "open_text" | "single_select" | "multi_select";

export const QUESTION_KINDS: { value: QuestionKind; label: string }[] = [
  { value: "text", label: "Context block (display text)" },
  { value: "open_text", label: "Open text" },
  { value: "single_select", label: "Single select" },
  { value: "multi_select", label: "Multi-select" },
];

export const MAX_TEXT_ANSWER = 4000;

/** The fixed privacy line shown above the first question (spec §3). */
export const PRIVACY_LINE =
  "Your name is visible to the admins with your answers. Classmates never see your answers. " +
  "After the survey closes, everyone sees totals for the multiple-choice questions.";

export interface SurveyOption {
  id: string;
  label: string;
  exclusive: boolean;
  position: number;
}

export interface SurveyQuestion {
  id: string;
  position: number;
  group_label: string | null;
  kind: QuestionKind;
  prompt: string;
  help: string | null;
  required: boolean;
  show_if_question_id: string | null;
  show_if_option_ids: string[] | null;
  required_if_question_id: string | null;
  required_if_option_ids: string[] | null;
  options: SurveyOption[];
}

export interface Answer {
  optionIds: string[];
  text: string | null;
}

/** Answers keyed by question id. */
export type Answers = Record<string, Answer>;

export function isSelectKind(kind: QuestionKind): boolean {
  return kind === "single_select" || kind === "multi_select";
}

/** Questions in display order (position, then id for a stable tie-break). */
export function sortQuestions<T extends { position: number; id: string }>(qs: readonly T[]): T[] {
  return [...qs].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

function sortedOptions(q: SurveyQuestion): SurveyOption[] {
  return [...q.options].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));
}

// ---------------------------------------------------------------------------
// Rules: show-if and required-if
// ---------------------------------------------------------------------------

/** Does question `qid`'s answer include any of `optionIds`? */
export function answerIncludesAny(
  answers: Answers,
  qid: string | null,
  optionIds: readonly string[] | null,
): boolean {
  if (!qid || !optionIds || optionIds.length === 0) return false;
  const a = answers[qid];
  if (!a) return false;
  return a.optionIds.some((id) => optionIds.includes(id));
}

function hasRule(qid: string | null, ids: readonly string[] | null): boolean {
  return Boolean(qid) && Boolean(ids && ids.length > 0);
}

/**
 * Is `q` shown, given the answers? A question with a show-if rule is shown
 * only when the referenced question is itself shown AND its answer includes
 * any of the listed options. Chains are followed; a cycle hides the question.
 */
export function isVisible(
  q: SurveyQuestion,
  answers: Answers,
  byId: ReadonlyMap<string, SurveyQuestion>,
  seen: ReadonlySet<string> = new Set(),
): boolean {
  if (!hasRule(q.show_if_question_id, q.show_if_option_ids)) return true;
  if (seen.has(q.id)) return false;
  const parent = byId.get(q.show_if_question_id!);
  if (!parent) return true; // rule points nowhere (question deleted) → ignore it
  const nextSeen = new Set(seen).add(q.id);
  if (!isVisible(parent, answers, byId, nextSeen)) return false;
  return answerIncludesAny(answers, q.show_if_question_id, q.show_if_option_ids);
}

/** Is `q` required right now? Hidden questions and display blocks never are. */
export function isRequired(
  q: SurveyQuestion,
  answers: Answers,
  byId: ReadonlyMap<string, SurveyQuestion>,
): boolean {
  if (q.kind === "text") return false;
  if (!isVisible(q, answers, byId)) return false;
  if (q.required) return true;
  return answerIncludesAny(answers, q.required_if_question_id, q.required_if_option_ids);
}

export function questionMap(qs: readonly SurveyQuestion[]): Map<string, SurveyQuestion> {
  return new Map(qs.map((q) => [q.id, q]));
}

// ---------------------------------------------------------------------------
// Selection: exclusive options and normalization
// ---------------------------------------------------------------------------

/**
 * Apply a checkbox/radio change. Single select keeps one option. For
 * multi-select, ticking an exclusive option clears the others; while an
 * exclusive option is ticked the others are disabled in the UI, and ticking a
 * normal option drops any exclusive one (defensive).
 */
export function toggleOption(
  q: SurveyQuestion,
  current: readonly string[],
  optionId: string,
  checked: boolean,
): string[] {
  const opt = q.options.find((o) => o.id === optionId);
  if (!opt) return [...current];
  if (q.kind === "single_select") return checked ? [optionId] : [];
  if (!checked) return current.filter((id) => id !== optionId);
  if (opt.exclusive) return [optionId];
  const exclusiveIds = new Set(q.options.filter((o) => o.exclusive).map((o) => o.id));
  const kept = current.filter((id) => id !== optionId && !exclusiveIds.has(id));
  return orderByPosition(q, [...kept, optionId]);
}

/** Option ids the UI should disable (an exclusive option is ticked). */
export function disabledOptionIds(q: SurveyQuestion, selected: readonly string[]): Set<string> {
  if (q.kind !== "multi_select") return new Set();
  const exclusiveTicked = q.options.some((o) => o.exclusive && selected.includes(o.id));
  if (!exclusiveTicked) return new Set();
  return new Set(q.options.filter((o) => !selected.includes(o.id)).map((o) => o.id));
}

function orderByPosition(q: SurveyQuestion, ids: readonly string[]): string[] {
  const order = new Map(sortedOptions(q).map((o, i) => [o.id, i]));
  return [...ids].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

/**
 * Server-side normalization of a submitted selection: drop unknown and
 * duplicate ids, order by option position, and apply the exclusive rule (an
 * exclusive option stands alone; if several are ticked the first wins).
 * Single select is NOT silently trimmed — more than one is a validation error.
 */
export function normalizeSelection(q: SurveyQuestion, ids: readonly string[]): string[] {
  const valid = new Set(q.options.map((o) => o.id));
  const unique = orderByPosition(q, [...new Set(ids.filter((id) => valid.has(id)))]);
  if (q.kind !== "multi_select") return unique;
  const firstExclusive = unique.find((id) => q.options.find((o) => o.id === id)?.exclusive);
  return firstExclusive ? [firstExclusive] : unique;
}

// ---------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------

export interface ValidationResult {
  ok: boolean;
  /** Cleaned answers: visible, answerable questions only (hidden ones discarded). */
  answers: Answers;
  /** Error message per question id. */
  errors: Record<string, string>;
}

/**
 * Validate and clean a submission. Questions are processed in display order so
 * visibility is computed from already-cleaned answers: changing Q5 from Yes to
 * No hides Q6 and discards Q6's answers, and anything that depended on Q6 is
 * hidden in turn. Hidden questions are never required.
 */
export function validateAnswers(
  questions: readonly SurveyQuestion[],
  raw: Answers,
): ValidationResult {
  const ordered = sortQuestions(questions);
  const byId = questionMap(ordered);
  const clean: Answers = {};
  const errors: Record<string, string> = {};

  // Pass 1: normalize every answer on its own terms.
  const normalized: Answers = {};
  for (const q of ordered) {
    if (q.kind === "text") continue;
    const a = raw[q.id];
    if (!a) continue;
    if (isSelectKind(q.kind)) {
      const ids = normalizeSelection(q, a.optionIds ?? []);
      if (q.kind === "single_select" && ids.length > 1) {
        errors[q.id] = "Choose one option.";
      }
      normalized[q.id] = { optionIds: q.kind === "single_select" ? ids.slice(0, 1) : ids, text: null };
    } else {
      const text = (a.text ?? "").trim();
      if (text.length > MAX_TEXT_ANSWER) {
        errors[q.id] = `Keep your answer under ${MAX_TEXT_ANSWER} characters.`;
      }
      normalized[q.id] = { optionIds: [], text: text ? text.slice(0, MAX_TEXT_ANSWER) : null };
    }
  }

  // Pass 2: in order, keep only visible answers; visibility reads `clean`, so
  // a hidden parent hides its children.
  for (const q of ordered) {
    if (q.kind === "text") continue;
    if (!isVisible(q, clean, byId)) {
      delete errors[q.id];
      continue;
    }
    const a = normalized[q.id];
    if (a && (a.optionIds.length > 0 || a.text)) clean[q.id] = a;
  }

  // Pass 3: required (incl. required-if), evaluated on the cleaned answers.
  for (const q of ordered) {
    if (errors[q.id]) continue;
    if (!isRequired(q, clean, byId)) continue;
    if (!clean[q.id]) {
      errors[q.id] = isSelectKind(q.kind) ? "Please choose an option." : "Please answer this question.";
    }
  }

  return { ok: Object.keys(errors).length === 0, answers: clean, errors };
}

/** Parse the JSON the member form posts into Answers (defensive: untrusted). */
export function parseAnswersPayload(json: string): Answers | null {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const out: Answers = {};
  for (const [qid, value] of Object.entries(data as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const v = value as { optionIds?: unknown; text?: unknown };
    const optionIds = Array.isArray(v.optionIds)
      ? v.optionIds.filter((x): x is string => typeof x === "string")
      : [];
    const text = typeof v.text === "string" ? v.text : null;
    out[qid] = { optionIds, text };
  }
  return out;
}

/** The RPC payload for save_survey_response (one entry per kept answer). */
export function toRpcAnswers(
  answers: Answers,
): { question_id: string; option_ids: string[]; text_value: string | null }[] {
  return Object.entries(answers).map(([question_id, a]) => ({
    question_id,
    option_ids: a.optionIds,
    text_value: a.text,
  }));
}

// ---------------------------------------------------------------------------
// Numbering and layout (computed from order — never typed)
// ---------------------------------------------------------------------------

export type SurveyBlock =
  | { type: "context"; question: SurveyQuestion }
  | { type: "question"; number: string; question: SurveyQuestion }
  | {
      type: "group";
      number: string;
      label: string;
      items: { label: string | null; question: SurveyQuestion }[];
    };

const LETTERS = "abcdefghijklmnopqrstuvwxyz";

function letter(i: number): string {
  return i < LETTERS.length ? LETTERS[i] : `${LETTERS[Math.floor(i / 26) - 1]}${LETTERS[i % 26]}`;
}

/**
 * Lay the survey out in blocks. Context blocks are unnumbered. Consecutive
 * questions sharing a group label form one numbered group whose answerable
 * sub-questions are lettered (4a, 4b, …). Everything else is numbered 1, 2, 3.
 */
export function layoutSurvey(questions: readonly SurveyQuestion[]): SurveyBlock[] {
  const blocks: SurveyBlock[] = [];
  let n = 0;
  for (const q of sortQuestions(questions)) {
    const group = q.group_label?.trim() || null;
    const last = blocks[blocks.length - 1];
    if (group) {
      if (last && last.type === "group" && last.label === group) {
        const answerable = last.items.filter((i) => i.label !== null).length;
        last.items.push({
          label: q.kind === "text" ? null : `${last.number}${letter(answerable)}`,
          question: q,
        });
      } else {
        n += 1;
        const num = String(n);
        blocks.push({
          type: "group",
          number: num,
          label: group,
          items: [{ label: q.kind === "text" ? null : `${num}${letter(0)}`, question: q }],
        });
      }
      continue;
    }
    if (q.kind === "text") {
      blocks.push({ type: "context", question: q });
      continue;
    }
    n += 1;
    blocks.push({ type: "question", number: String(n), question: q });
  }
  return blocks;
}

/** Question id → display label ("1", "4a"). Context blocks are absent. */
export function questionLabels(questions: readonly SurveyQuestion[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const b of layoutSurvey(questions)) {
    if (b.type === "question") out.set(b.question.id, b.number);
    if (b.type === "group") {
      for (const i of b.items) if (i.label) out.set(i.question.id, i.label);
    }
  }
  return out;
}

/** Ids of questions currently shown (context blocks included). */
export function visibleQuestionIds(
  questions: readonly SurveyQuestion[],
  answers: Answers,
): Set<string> {
  const byId = questionMap(questions);
  return new Set(questions.filter((q) => isVisible(q, answers, byId)).map((q) => q.id));
}

// ---------------------------------------------------------------------------
// Rule editing (builder)
// ---------------------------------------------------------------------------

/**
 * Resolve a show-if / required-if rule from the option ids the admin ticked.
 * All options must belong to ONE select question that comes before `q`.
 * Returns null fields for "no rule".
 */
export function resolveRule(
  questions: readonly SurveyQuestion[],
  q: Pick<SurveyQuestion, "id" | "position">,
  optionIds: readonly string[],
):
  | { ok: true; questionId: string | null; optionIds: string[] | null }
  | { ok: false; message: string } {
  const ids = [...new Set(optionIds.filter(Boolean))];
  if (ids.length === 0) return { ok: true, questionId: null, optionIds: null };
  const ordered = sortQuestions(questions);
  const ownIndex = ordered.findIndex((x) => x.id === q.id);
  const owners = new Set<string>();
  for (const id of ids) {
    const owner = ordered.find((x) => x.options.some((o) => o.id === id));
    if (!owner) return { ok: false, message: "A rule refers to an option that no longer exists." };
    owners.add(owner.id);
  }
  if (owners.size > 1) {
    return { ok: false, message: "A rule can only look at one question. Tick options from a single question." };
  }
  const ownerId = [...owners][0];
  const owner = ordered.find((x) => x.id === ownerId)!;
  if (!isSelectKind(owner.kind)) return { ok: false, message: "Rules can only look at select questions." };
  if (owner.id === q.id) return { ok: false, message: "A question can't depend on itself." };
  const ownerIndex = ordered.findIndex((x) => x.id === ownerId);
  if (ownIndex !== -1 && ownerIndex > ownIndex) {
    return { ok: false, message: "A rule can only look at an earlier question." };
  }
  return { ok: true, questionId: ownerId, optionIds: ids };
}

/** Move an item up or down in a list of ids; returns the new order. */
export function moveId(ids: readonly string[], id: string, dir: "up" | "down"): string[] {
  const out = [...ids];
  const i = out.indexOf(id);
  const j = dir === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= out.length) return out;
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

// ---------------------------------------------------------------------------
// Tallies
// ---------------------------------------------------------------------------

export interface AnswerRow {
  member_id: string;
  question_id: string;
  option_ids: string[] | null;
  text_value: string | null;
}

export interface OptionTally {
  optionId: string;
  label: string;
  count: number;
  /** Share of members who answered this question, 0–100, rounded. */
  percent: number;
}

export interface QuestionTally {
  questionId: string;
  answered: number;
  options: OptionTally[];
}

export function percent(count: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((count / total) * 100);
}

/** Per-option counts for one select question from raw answer rows (admin). */
export function tallyQuestion(q: SurveyQuestion, rows: readonly AnswerRow[]): QuestionTally {
  const mine = rows.filter((r) => r.question_id === q.id && (r.option_ids?.length ?? 0) > 0);
  const answered = new Set(mine.map((r) => r.member_id)).size;
  const options = sortedOptions(q).map((o) => {
    const count = mine.filter((r) => r.option_ids!.includes(o.id)).length;
    return { optionId: o.id, label: o.label, count, percent: percent(count, answered) };
  });
  return { questionId: q.id, answered, options };
}

/** Tallies for every select question. */
export function tallySurvey(
  questions: readonly SurveyQuestion[],
  rows: readonly AnswerRow[],
): Map<string, QuestionTally> {
  const out = new Map<string, QuestionTally>();
  for (const q of sortQuestions(questions)) {
    if (isSelectKind(q.kind)) out.set(q.id, tallyQuestion(q, rows));
  }
  return out;
}

export interface CountRow {
  question_id: string;
  option_id: string;
  votes: number;
  answered: number;
}

/** Tallies from the member-visible aggregate view (survey_option_counts). */
export function talliesFromCounts(
  questions: readonly SurveyQuestion[],
  counts: readonly CountRow[],
): Map<string, QuestionTally> {
  const out = new Map<string, QuestionTally>();
  for (const q of sortQuestions(questions)) {
    if (!isSelectKind(q.kind)) continue;
    const rows = counts.filter((c) => c.question_id === q.id);
    const answered = rows[0]?.answered ?? 0;
    out.set(q.id, {
      questionId: q.id,
      answered,
      options: sortedOptions(q).map((o) => {
        const count = rows.find((r) => r.option_id === o.id)?.votes ?? 0;
        return { optionId: o.id, label: o.label, count, percent: percent(count, answered) };
      }),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/**
 * One CSV cell. Cells that a spreadsheet would treat as a formula (leading
 * = + - @, or a leading tab/carriage return, per OWASP) get a single-quote
 * prefix; then cells containing a comma, quote, CR or LF are quoted with
 * doubled inner quotes (RFC 4180).
 */
export function csvCell(value: string | number | null | undefined): string {
  let s = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(rows: readonly (readonly (string | number | null | undefined)[])[]): string {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export interface CsvRespondent {
  memberId: string;
  name: string;
  email: string;
  submittedAt: string;
  updatedAt: string;
}

/** One row per respondent; one column per answerable question. */
export function surveyCsv(
  questions: readonly SurveyQuestion[],
  respondents: readonly CsvRespondent[],
  rows: readonly AnswerRow[],
): string {
  const answerable = sortQuestions(questions).filter((q) => q.kind !== "text");
  const labels = questionLabels(questions);
  const header = [
    "Name",
    "Email",
    "Submitted (UTC)",
    "Last updated (UTC)",
    ...answerable.map((q) => `${labels.get(q.id) ?? ""}. ${q.prompt}`.trim()),
  ];
  const byKey = new Map(rows.map((r) => [`${r.member_id}|${r.question_id}`, r]));
  const body = respondents.map((p) => [
    p.name,
    p.email,
    p.submittedAt,
    p.updatedAt,
    ...answerable.map((q) => {
      const r = byKey.get(`${p.memberId}|${q.id}`);
      if (!r) return "";
      if (isSelectKind(q.kind)) {
        const ids = r.option_ids ?? [];
        return sortedOptions(q)
          .filter((o) => ids.includes(o.id))
          .map((o) => o.label)
          .join("; ");
      }
      return r.text_value ?? "";
    }),
  ]);
  return toCsv([header, ...body]);
}

/** A filesystem-safe file name for the export. */
export function csvFileName(title: string, nowIso: string): string {
  const slug =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "survey";
  return `${slug}-${nowIso.slice(0, 10)}.csv`;
}

// ---------------------------------------------------------------------------
// Lifecycle + notices
// ---------------------------------------------------------------------------

export type SurveyStatus = "draft" | "open" | "closed";
export type SurveyPhase = "draft" | "open" | "closed";

/** Effective phase: an open survey is closed once closes_at has passed. */
export function surveyPhase(
  s: { status: SurveyStatus; closes_at: string | null },
  nowMs: number,
): SurveyPhase {
  if (s.status === "draft") return "draft";
  if (s.status === "closed") return "closed";
  if (!s.closes_at) return "closed";
  return Date.parse(s.closes_at) > nowMs ? "open" : "closed";
}

/** Whole days left until closes_at, rounded up (0 once closed). */
export function daysLeft(closesAt: string, nowMs: number): number {
  const ms = Date.parse(closesAt) - nowMs;
  if (ms <= 0) return 0;
  return Math.ceil(ms / 86_400_000);
}

/** Banner for an open survey the member hasn't answered (null if none). */
export function surveyBanner(
  s: { title: string; closes_at: string },
  responded: boolean,
  nowMs: number,
  closingLabel: string,
): { tone: "new" | "closing"; text: string } | null {
  if (responded) return null;
  const left = daysLeft(s.closes_at, nowMs);
  if (left <= 0) return null;
  if (left <= 3) {
    return {
      tone: "closing",
      text: `${s.title}: closes in ${left} day${left === 1 ? "" : "s"} (${closingLabel})`,
    };
  }
  return { tone: "new", text: `New survey: ${s.title} — closes ${closingLabel}` };
}

/**
 * Why a survey can't be opened yet (empty = ready): it needs a future closing
 * time, at least one answerable question, two or more options on every select
 * question, and rules that point at an earlier select question.
 */
export function openProblems(
  questions: readonly SurveyQuestion[],
  closesAt: string | null,
  nowMs: number,
): string[] {
  const problems: string[] = [];
  if (!closesAt) problems.push("Set a closing date and time.");
  else if (Date.parse(closesAt) <= nowMs) problems.push("The closing time is in the past.");
  if (!questions.some((q) => q.kind !== "text")) problems.push("Add at least one question.");
  const labels = questionLabels(questions);
  for (const q of sortQuestions(questions)) {
    const name = labels.get(q.id) ? `Question ${labels.get(q.id)}` : "A context block";
    if (isSelectKind(q.kind) && q.options.length < 2) {
      problems.push(`${name} needs at least two options.`);
    }
    for (const [kind, qid, ids] of [
      ["show-if", q.show_if_question_id, q.show_if_option_ids],
      ["required-if", q.required_if_question_id, q.required_if_option_ids],
    ] as const) {
      if (!qid || !ids || ids.length === 0) continue;
      const r = resolveRule(questions, q, ids);
      if (!r.ok || r.questionId !== qid) problems.push(`${name}: its ${kind} rule is broken — edit or remove it.`);
    }
  }
  return problems;
}

export function savedMessage(closingLabel: string): string {
  return `Saved. You can change your answers until ${closingLabel}.`;
}

// ---------------------------------------------------------------------------
// Time zones (Intl only, no libraries)
// ---------------------------------------------------------------------------

/** A usable IANA zone, falling back when unset or unknown. */
export function safeZone(zone: string | null | undefined, fallback = "UTC"): string {
  if (!zone) return fallback;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return fallback;
  }
}

function zoneParts(instant: Date, zone: string): Record<string, number> {
  const f = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const p: Record<string, number> = {};
  for (const part of f.formatToParts(instant)) {
    if (part.type !== "literal") p[part.type] = Number(part.value);
  }
  if (p.hour === 24) p.hour = 0;
  return p;
}

function offsetMs(instant: Date, zone: string): number {
  const p = zoneParts(instant, zone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/**
 * 'YYYY-MM-DDTHH:mm' wall clock in `zone` → UTC ISO string, or null if the
 * input is malformed. DST-safe via a double offset resolve.
 */
export function zonedWallClockToIso(local: string, zone: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return null;
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  let off = offsetMs(new Date(guess), zone);
  off = offsetMs(new Date(guess - off), zone);
  return new Date(guess - off).toISOString();
}

/** UTC ISO → 'YYYY-MM-DDTHH:mm' wall clock in `zone` (for datetime-local). */
export function isoToZonedWallClock(iso: string, zone: string): string {
  const p = zoneParts(new Date(iso), zone);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${p.year}-${pad(p.month)}-${pad(p.day)}T${pad(p.hour)}:${pad(p.minute)}`;
}

/** "Fri, Oct 30, 2026, 11:59 PM (Europe/Paris)" — US English, in `zone`. */
export function formatClosing(iso: string, zone: string): string {
  const s = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
  return `${s} (${zone.replace(/_/g, " ")})`;
}

/** "Oct 30, 2026" — date only, in `zone`. */
export function formatDay(iso: string, zone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(new Date(iso));
}
