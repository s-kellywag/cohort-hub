import "server-only";

import { createHash, randomUUID } from "node:crypto";
import { buildDemoCohort, type DemoRow, type DemoValue } from "./cohort";

/**
 * In-memory tables for DEMO_MODE. Built once per server process from the demo
 * cohort; writes made while you click around live until the process restarts.
 */
export type Row = Record<string, unknown>;

/** "@member:01" -> a stable UUID (the same md5 trick the SQL seed uses). */
export function demoUuid(key: string): string {
  const h = createHash("md5").update(`cohort-hub:${key.slice(1)}`).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function resolve(v: DemoValue): unknown {
  if (typeof v === "string" && v.startsWith("@")) return demoUuid(v);
  if (Array.isArray(v)) return v.map((x) => resolve(x as DemoValue));
  return v;
}

function materialize(rows: DemoRow[]): Row[] {
  return rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, resolve(v)])));
}

/** Column defaults applied on insert (mirrors the migrations where it matters). */
const DEFAULTS: Record<string, () => Row> = {
  topics: () => ({ status: "Raised", voting_open: true, vote_options: ["Yes", "Abstain", "No"], outcome: null, meeting_id: null }),
  votes: () => ({ choice: "Yes" }),
  rsvps: () => ({ status: "going" }),
  allowlist: () => ({ role: "member", status: "active" }),
  members: () => ({ role: "member", archived_at: null }),
  notifications: () => ({ read_at: null }),
  feedback: () => ({ status: "open" }),
  switch_requests: () => ({ status: "pending" }),
  surveys: () => ({ status: "draft" }),
  exchange_boxes: () => ({ kind: "expertise", archived_at: null }),
  exchange_sessions: () => ({ status: "confirmed", sequence: 0, mode: "voted" }),
  announcements: () => ({ comments_locked: false }),
  resources: () => ({ kind: "other" }),
};

/** Tables whose primary key is not `id`; used for upsert conflict targets. */
export const NATURAL_KEYS: Record<string, string[]> = {
  allowlist: ["email"],
  app_config: ["key"],
  feature_flags: ["key"],
  votes: ["topic_id", "member_id"],
  group_members: ["group_id", "member_id"],
  group_subjects: ["group_id", "subject_id"],
  member_sections: ["member_id", "subject_id"],
  survey_responses: ["survey_id", "member_id"],
  survey_answers: ["survey_id", "member_id", "question_id"],
  timeslot_responses: ["poll_id", "member_id"],
  exchange_experts: ["box_id", "member_id"],
  exchange_attendees: ["box_id", "member_id"],
  exchange_votes: ["date_id", "member_id"],
  exchange_polls: ["box_id"],
  exchange_box_meta: ["box_id"],
  exchange_session_rsvps: ["session_id", "member_id"],
  stays: ["residential_id", "member_id"],
};

export class DemoStore {
  tables: Record<string, Row[]> = {};

  constructor(today = new Date()) {
    const seed = buildDemoCohort(today);
    for (const [name, rows] of Object.entries(seed)) this.tables[name] = materialize(rows);
  }

  table(name: string): Row[] {
    return (this.tables[name] ??= []);
  }

  withDefaults(name: string, row: Row): Row {
    const now = new Date().toISOString();
    const keyed = NATURAL_KEYS[name] && !(name === "stays");
    return {
      ...(keyed ? {} : { id: randomUUID() }),
      created_at: now,
      ...(DEFAULTS[name]?.() ?? {}),
      ...row,
    };
  }

  /** Read-only views, computed the way the SQL views are (no author on topics). */
  view(name: string): Row[] | null {
    const t = (n: string) => this.table(n);
    switch (name) {
      case "topics_feed":
        return t("topics").map((tp) => ({
          id: tp.id, title: tp.title, description: tp.description, category: tp.category,
          status: tp.status, outcome: tp.outcome, meeting_id: tp.meeting_id, voting_open: tp.voting_open,
          vote_options: tp.vote_options, created_at: tp.created_at,
          vote_count: t("votes").filter((v) => v.topic_id === tp.id).length,
          comment_count: t("comments").filter((c) => c.topic_id === tp.id).length,
        }));
      case "comments_feed":
        return t("comments").map((c) => ({ id: c.id, topic_id: c.topic_id, body: c.body, created_at: c.created_at }));
      case "topic_vote_counts": {
        const m = new Map<unknown, number>();
        for (const v of t("votes")) m.set(v.topic_id, (m.get(v.topic_id) ?? 0) + 1);
        return [...m].map(([topic_id, votes]) => ({ topic_id, votes }));
      }
      case "topic_vote_breakdown": {
        const m = new Map<string, Row>();
        for (const v of t("votes")) {
          const k = `${v.topic_id}|${v.choice}`;
          const r = m.get(k) ?? { topic_id: v.topic_id, choice: v.choice, votes: 0 };
          r.votes = (r.votes as number) + 1;
          m.set(k, r);
        }
        return [...m.values()];
      }
      case "cohort_members":
        return t("members").filter((m) => !m.archived_at).map((m) => ({ id: m.id, name: m.name, whatsapp: m.whatsapp }));
      case "cohort_member_profiles":
        return t("members").filter((m) => !m.archived_at).map((m) => ({
          id: m.id, name: m.name, timezone: m.timezone, home_city: m.home_city, work_start: m.work_start, work_end: m.work_end,
        }));
      case "class_days_member":
        return t("class_days").map((d) => ({ id: d.id, subject_id: d.subject_id, date: d.date, earlier_cap: d.earlier_cap, later_cap: d.later_cap }));
      case "survey_option_counts": {
        const out: Row[] = [];
        for (const q of t("survey_questions")) {
          const s = t("surveys").find((x) => x.id === q.survey_id);
          if (!s || s.status !== "closed" || q.kind === "open_text" || q.kind === "text") continue;
          const answers = t("survey_answers").filter((a) => a.question_id === q.id);
          const responses = t("survey_responses").filter((r) => r.survey_id === q.survey_id).length;
          for (const o of t("survey_options").filter((x) => x.question_id === q.id)) {
            out.push({
              survey_id: q.survey_id, question_id: q.id, option_id: o.id,
              votes: answers.filter((a) => ((a.option_ids as unknown[]) ?? []).includes(o.id)).length,
              answered: answers.filter((a) => ((a.option_ids as unknown[]) ?? []).length > 0).length,
              responses,
            });
          }
        }
        return out;
      }
      default:
        return null;
    }
  }
}

const g = globalThis as unknown as { __cohortDemoStore?: DemoStore };

export function getDemoStore(): DemoStore {
  return (g.__cohortDemoStore ??= new DemoStore());
}
