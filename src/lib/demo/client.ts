import "server-only";

import { DEMO_LOGIN_CODE } from "./cohort";
import { DEMO_SESSION_COOKIE } from "./mode";
import { getDemoStore, NATURAL_KEYS, type DemoStore, type Row } from "./store";

/**
 * A small stand-in for the Supabase client, used only when DEMO_MODE=1.
 *
 * It implements the subset of the query builder this app calls (select,
 * insert, update, upsert, delete, eq/neq/in/is/gt/gte/lt/lte/not/contains/
 * match/filter, order, limit, single, maybeSingle, count) over the in-memory
 * demo store, plus enough of `auth`, `auth.admin`, `storage` and `rpc` for the
 * pages to work. It emulates the row-level-security rules that decide which
 * rows a member sees (own votes, own notifications, own survey answers, their
 * own cohort's rows plus rows shared with every cohort, archived members'
 * content hidden); the real rules live in supabase/migrations and are tested
 * there (npm run test:rls).
 */

export interface DemoCookies {
  get(name: string): string | undefined;
  set(name: string, value: string): void;
  delete(name: string): void;
}

type Result = { data: unknown; error: { message: string; code?: string } | null; count: number | null; status: number };
type Pred = (r: Row) => boolean;

/** Tables whose rows carry cohort_id directly (null = every cohort). */
const COHORT_TABLES = new Set([
  "key_dates", "residentials", "cycles", "subjects", "admin_meetings", "timeslot_polls", "groups",
  "events", "announcements", "resources", "surveys", "topics", "feedback", "feature_flags", "app_config",
]);
/** Cohort-owned tables whose new rows default to the author's cohort (default_cohort()). */
const COHORT_DEFAULT = new Set([...COHORT_TABLES].filter((t) => t !== "feature_flags" && t !== "app_config"));
/** Creator columns: rows by archived members are hidden (archived_hidden migration). */
const CREATOR: Record<string, string> = {
  events: "created_by", residential_events: "created_by", topics: "created_by", announcements: "posted_by",
  resources: "uploaded_by", stays: "member_id", rsvps: "member_id", votes: "member_id", comments: "member_id",
  announcement_comments: "member_id", survey_responses: "member_id", survey_answers: "member_id",
};

const same = (a: unknown, b: unknown) => (a === null || a === undefined ? b === null || b === undefined : String(a) === String(b));
const cmp = (a: unknown, b: unknown) => {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b));
};
function parseList(v: unknown): unknown[] {
  if (Array.isArray(v)) return v;
  return String(v).replace(/^\(|\)$/g, "").split(",").map((s) => s.trim().replace(/^"|"$/g, ""));
}

class DemoQuery implements PromiseLike<Result> {
  private op: "select" | "insert" | "update" | "delete" | "upsert" = "select";
  private preds: Pred[] = [];
  private orders: { col: string; asc: boolean; nullsFirst: boolean }[] = [];
  private lim: number | null = null;
  private offset = 0;
  private one: "single" | "maybe" | null = null;
  private countMode = false;
  private head = false;
  private returning = false;
  private payload: Row[] = [];
  private patch: Row = {};
  private conflict: string[] | null = null;
  private ignoreDup = false;

  constructor(private readonly client: DemoClient, private readonly name: string) {}

  select(_cols?: string, opts?: { count?: string; head?: boolean }) {
    if (this.op === "select") {
      if (opts?.count) this.countMode = true;
      if (opts?.head) this.head = true;
    } else this.returning = true;
    return this;
  }
  insert(rows: Row | Row[]) { this.op = "insert"; this.payload = Array.isArray(rows) ? rows : [rows]; return this; }
  upsert(rows: Row | Row[], opts?: { onConflict?: string; ignoreDuplicates?: boolean }) {
    this.op = "upsert";
    this.payload = Array.isArray(rows) ? rows : [rows];
    this.conflict = opts?.onConflict ? opts.onConflict.split(",").map((s) => s.trim()) : null;
    this.ignoreDup = Boolean(opts?.ignoreDuplicates);
    return this;
  }
  update(patch: Row) { this.op = "update"; this.patch = patch; return this; }
  delete() { this.op = "delete"; return this; }

  eq(c: string, v: unknown) { this.preds.push((r) => same(r[c], v)); return this; }
  neq(c: string, v: unknown) { this.preds.push((r) => !same(r[c], v)); return this; }
  gt(c: string, v: unknown) { this.preds.push((r) => r[c] != null && cmp(r[c], v) > 0); return this; }
  gte(c: string, v: unknown) { this.preds.push((r) => r[c] != null && cmp(r[c], v) >= 0); return this; }
  lt(c: string, v: unknown) { this.preds.push((r) => r[c] != null && cmp(r[c], v) < 0); return this; }
  lte(c: string, v: unknown) { this.preds.push((r) => r[c] != null && cmp(r[c], v) <= 0); return this; }
  in(c: string, vs: unknown[]) { this.preds.push((r) => vs.some((v) => same(r[c], v))); return this; }
  is(c: string, v: unknown) { this.preds.push((r) => (v === null ? r[c] == null : r[c] === v)); return this; }
  contains(c: string, vs: unknown[]) {
    this.preds.push((r) => Array.isArray(r[c]) && vs.every((v) => (r[c] as unknown[]).some((x) => same(x, v))));
    return this;
  }
  match(obj: Row) { for (const [k, v] of Object.entries(obj)) this.eq(k, v); return this; }
  not(c: string, op: string, v: unknown) {
    const inner = new DemoQuery(this.client, this.name);
    inner.filter(c, op, v);
    const p = inner.preds[0];
    this.preds.push((r) => !p(r));
    return this;
  }
  filter(c: string, op: string, v: unknown) {
    const map: Record<string, () => void> = {
      eq: () => this.eq(c, v), neq: () => this.neq(c, v), gt: () => this.gt(c, v), gte: () => this.gte(c, v),
      lt: () => this.lt(c, v), lte: () => this.lte(c, v), is: () => this.is(c, v === "null" ? null : v),
      in: () => this.in(c, parseList(v)), cs: () => this.contains(c, parseList(v)),
    };
    (map[op] ?? (() => this.preds.push(() => true)))();
    return this;
  }
  /**
   * PostgREST-style OR of simple filters: "a.is.null,a.eq.x". With
   * referencedTable, the filters apply to the joined parent row (e.g.
   * residentials for residential_events), as an !inner embed would.
   */
  or(expr: string, opts?: { referencedTable?: string }) {
    const parts = expr.split(",").map((p) => {
      const [c, op, ...rest] = p.split(".");
      const inner = new DemoQuery(this.client, this.name);
      inner.filter(c, op, rest.join("."));
      return inner.preds[0];
    });
    const refTable = opts?.referencedTable;
    this.preds.push((r) => {
      let target: Row | undefined = r;
      if (refTable) {
        const fk = `${refTable.replace(/s$/, "")}_id`;
        target = this.client.store.table(refTable).find((x) => same(x.id, r[fk]));
      }
      return target !== undefined && parts.some((p) => p(target as Row));
    });
    return this;
  }
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean }) {
    const asc = opts?.ascending ?? true;
    this.orders.push({ col, asc, nullsFirst: opts?.nullsFirst ?? !asc });
    return this;
  }
  limit(n: number) { this.lim = n; return this; }
  range(from: number, to: number) { this.offset = from; this.lim = to - from + 1; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  abortSignal() { return this; }

  then<A = Result, B = never>(ok?: ((v: Result) => A | PromiseLike<A>) | null, bad?: ((e: unknown) => B | PromiseLike<B>) | null) {
    let res: Result;
    try { res = this.run(); } catch (e) { return Promise.reject(e).then(ok, bad); }
    return Promise.resolve(res).then(ok, bad);
  }

  private visible(rows: Row[]): Row[] {
    if (this.client.isServiceRole) return rows;
    return rows.filter((r) => this.client.canRead(this.name, r));
  }

  private finish(rows: Row[]): Result {
    let out = rows.map((r) => ({ ...r }));
    if (this.lim !== null) out = out.slice(this.offset, this.offset + this.lim);
    if (this.one) {
      if (out.length === 1) return { data: out[0], error: null, count: null, status: 200 };
      if (out.length === 0 && this.one === "maybe") return { data: null, error: null, count: null, status: 200 };
      return { data: null, error: { code: "PGRST116", message: `Expected one row, got ${out.length}` }, count: null, status: 406 };
    }
    return { data: out, error: null, count: null, status: 200 };
  }

  private run(): Result {
    const store: DemoStore = this.client.store;
    const match = (r: Row) => this.preds.every((p) => p(r));

    if (this.op === "select") {
      const view = store.view(this.name, this.client.isServiceRole ? null : this.client);
      let rows = (view ?? this.visible(store.table(this.name))).filter(match);
      for (const o of [...this.orders].reverse()) {
        rows = [...rows].sort((a, b) => {
          const x = a[o.col], y = b[o.col];
          if (x == null || y == null) return x == null && y == null ? 0 : (x == null) === o.nullsFirst ? -1 : 1;
          return o.asc ? cmp(x, y) : -cmp(x, y);
        });
      }
      if (this.countMode) {
        const count = rows.length;
        return { data: this.head ? null : rows.map((r) => ({ ...r })), error: null, count, status: 200 };
      }
      return this.finish(rows);
    }

    const table = store.table(this.name);
    if (this.op === "insert" || this.op === "upsert") {
      const keys = this.conflict ?? NATURAL_KEYS[this.name] ?? ["id"];
      const written: Row[] = [];
      for (const raw of this.payload) {
        const existing = table.find((r) => keys.every((k) => raw[k] !== undefined && same(r[k], raw[k])));
        if (existing) {
          if (this.op === "insert") {
            return { data: null, error: { code: "23505", message: `duplicate key value violates unique constraint on ${this.name}` }, count: null, status: 409 };
          }
          if (!this.ignoreDup) Object.assign(existing, raw);
          written.push(existing);
        } else {
          const withCohort = COHORT_DEFAULT.has(this.name) && !("cohort_id" in raw)
            ? { ...raw, cohort_id: this.client.myCohort() ?? store.firstCohort() }
            : raw;
          const row = store.withDefaults(this.name, withCohort);
          table.push(row);
          written.push(row);
        }
      }
      return this.returning ? this.finish(written) : { data: null, error: null, count: null, status: 201 };
    }

    const hits = this.visible(table).filter(match);
    if (this.op === "update") {
      for (const r of hits) Object.assign(r, this.patch);
    } else {
      store.tables[this.name] = table.filter((r) => !hits.includes(r));
    }
    return this.returning ? this.finish(hits) : { data: null, error: null, count: null, status: 204 };
  }
}

export class DemoClient {
  readonly store = getDemoStore();

  constructor(
    private readonly cookies: DemoCookies | null,
    readonly memberId: string | null,
    readonly isServiceRole: boolean,
  ) {}

  private me(): Row | undefined {
    const m = this.store.table("members").find((x) => x.id === this.memberId);
    return m && !m.archived_at ? m : undefined;
  }

  isAdmin(): boolean {
    return this.me()?.role === "admin";
  }

  isOwner(): boolean {
    return this.me()?.is_owner === true;
  }

  myCohort(): string | null {
    return (this.me()?.cohort_id as string | undefined) ?? null;
  }

  /** can_see_cohort(): own cohort, rows shared with every cohort (null), or the owner. */
  canSeeCohort(c: unknown): boolean {
    if (!this.me()) return false;
    return c == null || same(c, this.myCohort()) || this.isOwner();
  }

  /** can_admin_cohort(): the owner, or an admin of that cohort (any admin for shared rows). */
  canAdminCohort(c: unknown): boolean {
    return this.isOwner() || (this.isAdmin() && (c == null || same(c, this.myCohort())));
  }

  private isActive(id: unknown): boolean {
    if (id == null) return true;
    const m = this.store.table("members").find((x) => same(x.id, id));
    return !m || !m.archived_at;
  }

  private parent(table: string, id: unknown): Row | undefined {
    return this.store.table(table).find((x) => same(x.id, id));
  }

  /** Can the signed-in member read this row? Mirrors the SELECT policies. */
  canRead(table: string, r: Row): boolean {
    const me = this.me();
    if (!me) return false;
    const mine = (col: string) => same(r[col], this.memberId);
    const creator = CREATOR[table];
    if (creator && !this.isActive(r[creator])) return false;
    const seeParent = (t: string, id: unknown) => {
      const p = this.parent(t, id);
      return p !== undefined && this.canRead(t, p);
    };
    const adminOfParent = (t: string, id: unknown) => {
      const p = this.parent(t, id);
      return p !== undefined && this.canAdminCohort(p.cohort_id);
    };
    switch (table) {
      case "members": return mine("id") || this.canAdminCohort(r.cohort_id);
      case "allowlist": return this.canAdminCohort(r.cohort_id);
      case "app_config": return this.canAdminCohort(r.cohort_id);
      case "topics": return this.canAdminCohort(r.cohort_id);
      case "surveys": return this.canAdminCohort(r.cohort_id) || (this.canSeeCohort(r.cohort_id) && r.status !== "draft");
      case "feedback": return mine("member_id") || this.isAdmin();
      case "notifications": return mine("member_id");
      case "votes": return mine("member_id") || adminOfParent("topics", r.topic_id);
      case "comments": return adminOfParent("topics", r.topic_id);
      case "stays": case "residential_events": return seeParent("residentials", r.residential_id);
      case "rsvps": return seeParent(r.subject_type === "event" ? "events" : "residential_events", r.subject_id);
      case "announcement_comments": return seeParent("announcements", r.announcement_id);
      case "group_members": case "group_subjects": return seeParent("groups", r.group_id);
      case "class_days": return seeParent("subjects", r.subject_id);
      case "member_sections": return mine("member_id") || adminOfParent("subjects", r.subject_id);
      case "switch_requests": {
        const day = this.parent("class_days", r.class_day_id);
        return mine("member_id") || (day !== undefined && adminOfParent("subjects", day.subject_id));
      }
      case "timeslot_responses": return mine("member_id") || adminOfParent("timeslot_polls", r.poll_id);
      case "survey_questions": return seeParent("surveys", r.survey_id);
      case "survey_options": return seeParent("survey_questions", r.question_id);
      case "survey_responses": case "survey_answers": return mine("member_id") || adminOfParent("surveys", r.survey_id);
      default:
        return COHORT_TABLES.has(table) ? this.canSeeCohort(r.cohort_id) : true;
    }
  }

  from(name: string) {
    return new DemoQuery(this, name);
  }

  async rpc(name: string, args: Record<string, unknown>): Promise<Result> {
    if (name === "save_survey_response" && this.memberId) {
      const surveyId = args.p_survey_id as string;
      const survey = this.store.table("surveys").find((s) => s.id === surveyId);
      if (!survey || survey.status !== "open") return { data: null, error: { message: "survey not open" }, count: null, status: 400 };
      const now = new Date().toISOString();
      const t = this.store.tables;
      t.survey_answers = this.store.table("survey_answers").filter((a) => !(a.survey_id === surveyId && a.member_id === this.memberId));
      for (const a of (args.p_answers as Row[]) ?? []) t.survey_answers.push({ survey_id: surveyId, member_id: this.memberId, ...a });
      const resp = this.store.table("survey_responses").find((r) => r.survey_id === surveyId && r.member_id === this.memberId);
      if (resp) resp.updated_at = now;
      else t.survey_responses.push({ survey_id: surveyId, member_id: this.memberId, submitted_at: now, updated_at: now });
      return { data: null, error: null, count: null, status: 200 };
    }
    if (name === "hub_owners") {
      // Owners' names for every cohort's admins (read-only, not a members row).
      const owners = this.isAdmin()
        ? this.store.table("members").filter((m) => m.is_owner && !m.archived_at).map((m) => ({ name: m.name, email: m.email }))
        : [];
      return { data: owners, error: null, count: null, status: 200 };
    }
    return { data: null, error: null, count: null, status: 200 };
  }

  private userFor(m: Row | undefined) {
    return m ? { id: m.id as string, email: m.email as string, last_sign_in_at: (m.last_sign_in_at as string) ?? null } : null;
  }

  /** Mirrors the DB trigger: an allowlisted address gets a members row on first sign-in or invite. */
  private ensureMember(email: string): Row | undefined {
    const members = this.store.table("members");
    let m = members.find((x) => same(x.email, email));
    const allowed = this.store.table("allowlist").find((a) => same(a.email, email) && a.status === "active");
    if (!m && allowed) {
      m = this.store.withDefaults("members", {
        email, name: null, role: allowed.role, last_sign_in_at: null,
        cohort_id: allowed.cohort_id ?? this.store.firstCohort(),
      });
      members.push(m);
    }
    return m;
  }

  get auth() {
    return {
      getUser: async () => {
        const m = this.store.table("members").find((x) => x.id === this.memberId && !x.archived_at);
        return { data: { user: this.userFor(m) }, error: null };
      },
      signInWithOtp: async () => {
        console.info(`[demo] no email sent; the demo sign-in code is ${DEMO_LOGIN_CODE}`);
        return { data: {}, error: null };
      },
      verifyOtp: async ({ email, token }: { email: string; token: string }) => {
        if (token !== DEMO_LOGIN_CODE) return { data: {}, error: { message: "Invalid demo code", status: 401 } };
        const m = this.ensureMember(email);
        if (!m || m.archived_at) return { data: {}, error: { message: "Not on the allowlist", status: 403 } };
        m.last_sign_in_at = new Date().toISOString();
        this.cookies?.set(DEMO_SESSION_COOKIE, m.id as string);
        return { data: { user: this.userFor(m) }, error: null };
      },
      signOut: async () => {
        this.cookies?.delete(DEMO_SESSION_COOKIE);
        return { error: null };
      },
      admin: {
        listUsers: async ({ page = 1, perPage = 50 }: { page?: number; perPage?: number } = {}) => {
          const all = this.store.table("members").map((m) => this.userFor(m)!);
          return { data: { users: all.slice((page - 1) * perPage, page * perPage) }, error: null };
        },
        createUser: async ({ email }: { email: string; email_confirm?: boolean }) => {
          if (this.store.table("members").some((x) => same(x.email, email))) {
            return { data: { user: null }, error: { message: "A user with this email address has already been registered", status: 422 } };
          }
          const m = this.ensureMember(email);
          return m ? { data: { user: this.userFor(m) }, error: null } : { data: { user: null }, error: { message: "Not allowlisted", status: 400 } };
        },
        updateUserById: async (id: string) => {
          const m = this.store.table("members").find((x) => x.id === id);
          return { data: { user: this.userFor(m) }, error: m ? null : { message: "User not found", status: 404 } };
        },
        inviteUserByEmail: async (email: string) => {
          const m = this.ensureMember(email);
          return m ? { data: { user: this.userFor(m) }, error: null } : { data: { user: null }, error: { message: "Not allowlisted" } };
        },
        deleteUser: async (id: string) => {
          this.store.tables.members = this.store.table("members").filter((m) => m.id !== id);
          return { data: {}, error: null };
        },
      },
    };
  }

  get storage() {
    return {
      from: () => ({
        upload: async (path: string) => ({ data: { path }, error: null }),
        remove: async () => ({ data: [], error: null }),
        createSignedUrl: async () => ({ data: { signedUrl: "#demo-file" }, error: null }),
      }),
    };
  }
}
