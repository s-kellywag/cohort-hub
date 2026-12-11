/**
 * The demo cohort: invented people and invented plans, built relative to
 * `today` so every screenshot and local run looks current.
 *
 * One source, two consumers:
 *   - scripts/make-demo-cohort.mjs turns it into supabase/seed.sql for a local
 *     Supabase (`supabase db reset`), and
 *   - src/lib/demo/store.ts loads it into memory for DEMO_MODE=1, which runs the
 *     whole app with no database at all.
 *
 * Ids are symbolic ("@member:01"). The SQL writer turns them into stable UUIDs
 * with md5(); the in-memory store does the same in JavaScript. Every address is
 * on the reserved domain cohort.example (RFC 2606). No real people.
 *
 * Plain TypeScript, no imports, so Node scripts can import it directly.
 */

export type DemoValue = string | number | boolean | null | string[] | DemoValue[];
export type DemoRow = Record<string, DemoValue>;
export type DemoTables = Record<string, DemoRow[]>;

/** The one-time code that signs anyone in while DEMO_MODE=1. */
export const DEMO_LOGIN_CODE = "000000";
export const DEMO_DOMAIN = "cohort.example";
export const DEMO_COHORT_NAME = "Demo Cohort 2027";
/** Marker the LMS calendar source recognizes as "use the built-in demo feed". */
export const DEMO_LMS_ICS_URL = "demo:lms";

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty"];

/** 1 -> "One", 24 -> "Twenty-Four". */
export function numberWord(n: number): string {
  if (n < 20) return ONES[n];
  const t = TENS[Math.floor(n / 10)];
  return n % 10 ? `${t}-${ONES[n % 10]}` : t;
}

export const pad2 = (n: number) => String(n).padStart(2, "0");
export const memberKey = (n: number) => `@member:${pad2(n)}`;
export const memberEmail = (n: number) => `student${pad2(n)}@${DEMO_DOMAIN}`;
/** Obviously invented: every demo person has the surname "Example". */
const FIRST_NAMES = [
  "Avery", "Blake", "Casey", "Devon", "Emery", "Finley", "Gray", "Harper", "Indigo", "Jordan", "Kai", "Logan",
  "Morgan", "Noel", "Oakley", "Parker", "Quinn", "Reese", "Sage", "Taylor", "Umber", "Vale", "Wren", "Yael",
  "Zion", "Arden", "Bellamy",
];
export const memberName = (n: number) => `${FIRST_NAMES[(n - 1) % FIRST_NAMES.length]} Example`;

export const DEMO_MEMBER_COUNT = 24;
/** Two admins in North, one in South. */
export const DEMO_ADMINS = [1, 2, 17];
/** The hub owner: a North admin who can see and manage every cohort. */
export const DEMO_OWNER = 1;

/**
 * Two invented cohorts of one program, to show multi-cohort support: members
 * 1-16 are in North, 17-24 in South. Rows with cohort_id null are shared with
 * every cohort.
 */
export const DEMO_COHORTS = [
  { id: "@cohort:north", code: "north", name: `${DEMO_COHORT_NAME} – North`, badge: "NORTH 27", sort_order: 1 },
  { id: "@cohort:south", code: "south", name: `${DEMO_COHORT_NAME} – South`, badge: "SOUTH 27", sort_order: 2 },
] as const;
export const NORTH = DEMO_COHORTS[0].id;
export const SOUTH = DEMO_COHORTS[1].id;
/** The cohort of demo member n. */
export const cohortOf = (n: number): string => (n <= 16 ? NORTH : SOUTH);

/**
 * Core subjects every cohort takes, loaded for each cohort so admins never
 * create them by hand. Edit this list to your program's own subjects; the
 * class-switch flow uses the ones with switching on.
 */
export const DEMO_SUBJECTS = [
  { code: "TP", name: "Team project", switch_enabled: true },
  { code: "CL", name: "Case lab", switch_enabled: true },
  { code: "DS", name: "Data skills", switch_enabled: false },
] as const;

const ZONES: [string, string][] = [
  ["Europe/London", "London"], ["America/New_York", "New York"], ["Asia/Singapore", "Singapore"],
  ["Europe/Berlin", "Berlin"], ["America/Sao_Paulo", "São Paulo"], ["Asia/Dubai", "Dubai"],
  ["Africa/Nairobi", "Nairobi"], ["Asia/Tokyo", "Tokyo"],
];

export function buildDemoCohort(today: Date = new Date()): DemoTables {
  const base = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
  const day = (offset: number) => {
    const d = new Date(base);
    d.setUTCDate(d.getUTCDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  /** Timestamp `offset` days from today at hh:mm UTC. */
  const at = (offset: number, hh = 12, mm = 0) => `${day(offset)}T${pad2(hh)}:${pad2(mm)}:00.000Z`;

  const t: DemoTables = {};
  const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
  const members = range(DEMO_MEMBER_COUNT);
  /** Mirrors can_see_cohort(): a member sees their own cohort's rows and shared (null) rows. */
  const sees = (n: number, cohort: DemoValue) => cohort === null || cohort === cohortOf(n) || n === DEMO_OWNER;

  // ---- Cohorts ----
  t.cohorts = DEMO_COHORTS.map((c) => ({ ...c, created_at: at(-150) }));

  // ---- People: allowlist + members (+ two invited, one revoked) ----
  t.allowlist = [
    ...members.map((n) => ({
      email: memberEmail(n),
      role: DEMO_ADMINS.includes(n) ? "admin" : "member",
      status: "active",
      invited_by: n === 1 ? null : memberKey(n <= 16 ? 1 : 17),
      created_at: at(-120 + n),
      cohort_id: cohortOf(n),
    })),
    { email: memberEmail(25), role: "member", status: "active", invited_by: memberKey(1), created_at: at(-3), cohort_id: NORTH },
    { email: memberEmail(26), role: "member", status: "active", invited_by: memberKey(17), created_at: at(-1), cohort_id: SOUTH },
    { email: memberEmail(27), role: "member", status: "revoked", invited_by: memberKey(1), created_at: at(-60), cohort_id: NORTH },
  ];
  // A few members share a WhatsApp number (fictional 555-01xx numbers), each
  // with a different "who can see it" choice.
  const WHATSAPP: Record<number, [string, DemoValue]> = {
    3: ["all", []], 6: ["own", []], 9: ["chosen", [SOUTH]], 18: ["chosen", [NORTH]], 20: ["own", []],
  };
  t.members = members.map((n) => {
    const [tz, city] = ZONES[(n - 1) % ZONES.length];
    return {
      id: memberKey(n),
      email: memberEmail(n),
      name: memberName(n),
      role: DEMO_ADMINS.includes(n) ? "admin" : "member",
      created_at: at(-120 + n),
      archived_at: null,
      lms_ics_url: null,
      calendar_token: `demo-calendar-token-${pad2(n)}`,
      whatsapp: WHATSAPP[n] ? `+1 555 01${pad2(n)}` : null,
      whatsapp_scope: WHATSAPP[n]?.[0] ?? "own",
      whatsapp_cohorts: WHATSAPP[n]?.[1] ?? [],
      cohort_id: cohortOf(n),
      is_owner: n === DEMO_OWNER,
      timezone: tz,
      home_city: city,
      work_start: 9,
      work_end: 18,
      last_sign_in_at: n <= 22 ? at(-(n % 9), 8 + (n % 10)) : null,
    };
  });

  // ---- App settings and feature flags, per cohort ----
  t.app_config = DEMO_COHORTS.flatMap((c) => [
    { cohort_id: c.id, key: "LMS_LINK", value: `https://lms.example/${c.code}/my-courses` },
    { cohort_id: c.id, key: "LMS_ICS_URL", value: DEMO_LMS_ICS_URL },
    { cohort_id: c.id, key: "WHATSAPP_URL", value: "" },
    { cohort_id: c.id, key: "SWITCH_EARLIER_START", value: c.id === NORTH ? "09:00" : "10:00" },
  ]);
  const PAGES = [
    "/calendar", "/events", "/residentials", "/topics", "/scheduling", "/resources", "/announcements",
    "/feedback", "/about", "/switches", "/class-time", "/expertise-exchange", "/contribute", "/surveys",
  ];
  // South has not switched on class switches or the class-time check yet.
  const SOUTH_OFF = new Set(["/switches", "/class-time"]);
  t.feature_flags = DEMO_COHORTS.flatMap((c) =>
    PAGES.map((key) => ({
      cohort_id: c.id, key, enabled: !(c.id === SOUTH && SOUTH_OFF.has(key)), updated_at: at(-30),
      updated_by: memberKey(c.id === NORTH ? 1 : 17),
    })),
  );

  // ---- Key dates (generic milestones, no course names) ----
  t.key_dates = [
    { id: "@kd:1", title: "Term 2 begins", course: null, date: day(4), type: "Module", is_residential: false, created_at: at(-90), cohort_id: null },
    { id: "@kd:2", title: "Group project proposals due", course: null, date: day(11), type: "Deadline", is_residential: false, created_at: at(-90), cohort_id: NORTH },
    { id: "@kd:3", title: "Spring trip week (all cohorts)", course: null, date: day(23), type: "Module", is_residential: true, created_at: at(-90), cohort_id: null },
    { id: "@kd:4", title: "Mid-year review", course: null, date: day(38), type: "Exam", is_residential: false, created_at: at(-90), cohort_id: NORTH },
    { id: "@kd:5", title: "Group project proposals due", course: null, date: day(14), type: "Deadline", is_residential: false, created_at: at(-90), cohort_id: SOUTH },
    { id: "@kd:6", title: "South cohort weekend", course: null, date: day(45), type: "Module", is_residential: true, created_at: at(-90), cohort_id: SOUTH },
  ];

  // ---- Social events + RSVPs ----
  // [title, description, location, day offset, hour, virtual, organizer, cohort (null = every cohort)]
  const events = [
    ["Welcome-back dinner", "Long table, everyone welcome. Partners too.", "Harbor Kitchen (invented)", 2, 19, false, 2, NORTH],
    ["Saturday morning run", "5 km loop, all paces. Coffee after.", "Riverside park gate", 5, 8, false, 4, NORTH],
    ["Virtual coffee roulette", "Random pairs across both cohorts, 20 minutes each.", "Video call", 7, 17, true, 1, null],
    ["Board game night", "Bring a game or just come.", "Gray Example's place", 12, 19, false, 7, NORTH],
    ["Speaker series: building a side project", "A classmate shares what worked and what didn't.", "Video call", 16, 18, true, 18, SOUTH],
    ["End-of-term picnic", "Food sign-up sheet in the chat.", "Central park lawn", 26, 13, false, 17, SOUTH],
  ] as const;
  t.events = events.map(([title, description, location, offset, hour, virtual, organizer, cohort], i) => ({
    id: `@event:${i + 1}`,
    title, description, location,
    starts_at: at(offset, hour),
    ends_at: at(offset, hour + 2),
    is_virtual: virtual,
    created_by: memberKey(organizer),
    created_at: at(-20 + i),
    whatsapp: null,
    cohort_id: cohort,
  }));
  t.rsvps = [];
  t.events.forEach((e, i) => {
    members.forEach((n) => {
      if ((n + i) % 3 === 0 || !sees(n, e.cohort_id)) return;
      t.rsvps.push({
        id: `@rsvp:e${i + 1}:${n}`,
        subject_type: "event",
        subject_id: e.id as string,
        member_id: memberKey(n),
        status: (n + i) % 5 === 0 ? "maybe" : "going",
        created_at: at(-10 + (n % 7)),
      });
    });
  });

  // ---- Trips (residentials) with room lists and trip events ----
  t.residentials = [
    { id: "@trip:1", name: "Spring trip (all cohorts)", location: "Lakeside town (invented)", start_date: day(23), end_date: day(27), sort_order: 1, created_at: at(-80), cohort_id: null },
    { id: "@trip:2", name: "Summer study week", location: "Coastal city (invented)", start_date: day(72), end_date: day(78), sort_order: 2, created_at: at(-80), cohort_id: NORTH },
    { id: "@trip:3", name: "South cohort weekend", location: "Mountain village (invented)", start_date: day(45), end_date: day(47), sort_order: 3, created_at: at(-80), cohort_id: SOUTH },
  ];
  const places = ["Hotel North (invented)", "Hostel by the station", "Shared apartment, old town", "Guesthouse Linden (invented)"];
  t.stays = [];
  members.forEach((n) => {
    if (n % 4 === 0) return;
    t.stays.push({
      id: `@stay:1:${n}`, residential_id: "@trip:1", member_id: memberKey(n),
      place: places[n % places.length], open_to_share: n % 3 === 0,
      notes: n % 3 === 0 ? "Twin room, happy to share" : null, created_at: at(-15 + (n % 10)),
    });
    if (n % 3 === 0) {
      const trip = cohortOf(n) === NORTH ? 2 : 3;
      t.stays.push({
        id: `@stay:${trip}:${n}`, residential_id: `@trip:${trip}`, member_id: memberKey(n),
        place: places[(n + 1) % places.length], open_to_share: true, notes: null, created_at: at(-5),
      });
    }
  });
  t.residential_events = [
    { id: "@tripevent:1", residential_id: "@trip:1", title: "Arrival drinks", description: "First evening, terrace bar.", place: "Hotel North (invented)", starts_at: at(23, 19), headcount_cap: null, created_by: memberKey(4), created_at: at(-12), whatsapp: null },
    { id: "@tripevent:2", residential_id: "@trip:1", title: "Lake walk", description: "Easy 8 km, back by lunch.", place: "Harbor steps", starts_at: at(25, 7), headcount_cap: 14, created_by: memberKey(9), created_at: at(-9), whatsapp: null },
    { id: "@tripevent:3", residential_id: "@trip:2", title: "Beach volleyball", description: null, place: "North beach", starts_at: at(74, 17), headcount_cap: 12, created_by: memberKey(6), created_at: at(-3), whatsapp: null },
    { id: "@tripevent:4", residential_id: "@trip:3", title: "Hut dinner", description: "Booked for 10.", place: "Village hut (invented)", starts_at: at(45, 19), headcount_cap: 10, created_by: memberKey(19), created_at: at(-2), whatsapp: null },
  ];
  const tripCohort = (id: DemoValue) => t.residentials.find((r) => r.id === id)?.cohort_id ?? null;
  t.residential_events.forEach((e, i) => {
    members.forEach((n) => {
      if ((n * (i + 2)) % 4 !== 1 || !sees(n, tripCohort(e.residential_id))) return;
      t.rsvps.push({
        id: `@rsvp:r${i + 1}:${n}`, subject_type: "residential_event", subject_id: e.id as string,
        member_id: memberKey(n), status: "going", created_at: at(-4),
      });
    });
  });

  // ---- Nomination round: pseudonymous topics with Yes / Abstain / No votes ----
  const topics = [
    ["Record the live sessions by default", "Several of us travel for work. Recordings would help us catch up.", "Academic", "Under discussion"],
    ["Earlier notice for group assignments", "Two weeks' notice instead of one would make team planning easier.", "Academic", "Raised"],
    ["Quiet room during trip weeks", "A bookable room for calls during the day.", "Logistics", "Raised"],
    ["Shared notes template", "One template so notes are easy to swap before reviews.", "Community", "Raised"],
    ["Fewer late-evening sessions", "Sessions after 20:00 are hard for the Asia-based half of the class.", "Scheduling", "Taken to admin"],
    ["Visa letters for the summer week", "Ask the office for letters two months ahead.", "Logistics", "Resolved"],
  ] as const;
  t.topics = topics.map(([title, description, category, status], i) => ({
    id: `@topic:${i + 1}`, title, description, category, status,
    outcome: status === "Resolved" ? "Letters now go out eight weeks before each trip." : null,
    cycle_id: null, meeting_id: null,
    voting_open: status !== "Resolved",
    vote_options: ["Yes", "Abstain", "No"],
    created_by: memberKey(((i * 5) % DEMO_MEMBER_COUNT) + 1),
    created_at: at(-14 + i * 2, 10),
    cohort_id: cohortOf(((i * 5) % DEMO_MEMBER_COUNT) + 1),
  }));
  t.votes = [];
  t.topics.forEach((tp, i) => {
    const share = [0.8, 0.65, 0.5, 0.4, 0.7, 0.55][i];
    members.forEach((n) => {
      if (((n * 37 + i * 11) % 100) / 100 > share || !sees(n, tp.cohort_id)) return;
      const r = (n * 7 + i * 3) % 10;
      t.votes.push({
        topic_id: tp.id as string, member_id: memberKey(n),
        choice: r < 7 ? "Yes" : r < 9 ? "Abstain" : "No", created_at: at(-10 + (n % 9)),
      });
    });
  });
  t.comments = [
    { id: "@comment:1", topic_id: "@topic:1", member_id: memberKey(8), body: "Even audio only would help.", created_at: at(-9, 9) },
    { id: "@comment:2", topic_id: "@topic:1", member_id: memberKey(15), body: "Agree. Time zones make some sessions impossible for me.", created_at: at(-8, 14) },
    { id: "@comment:3", topic_id: "@topic:5", member_id: memberKey(18), body: "Raised at the monthly call; waiting on a reply.", created_at: at(-2, 16) },
  ];
  t.cycles = [];
  t.admin_meetings = [
    { id: "@meeting:1", title: "Monthly reps call", meeting_date: day(6), notes: "Bring the top three topics.", created_at: at(-20), cohort_id: NORTH },
    { id: "@meeting:2", title: "South reps call", meeting_date: day(9), notes: null, created_at: at(-20), cohort_id: SOUTH },
  ];

  // ---- Announcements (+ a comment) ----
  t.announcements = [
    { id: "@ann:1", title: "Spring trip room list is open", body: "Both cohorts share the spring trip. Add where you're staying on the Trips page so we can share rides and rooms.", posted_by: memberKey(1), created_at: at(-1, 9), comments_locked: false, cohort_id: null },
    { id: "@ann:2", title: "Vote on this round's topics", body: "Topics are open. Votes are counted per topic and nobody can see who voted what.", posted_by: memberKey(2), created_at: at(-4, 11), comments_locked: false, cohort_id: NORTH },
    { id: "@ann:3", title: "Welcome to the new term", body: "Calendar, events and surveys all live here now. Tell us what's missing on the Feedback page.", posted_by: memberKey(1), created_at: at(-12, 8), comments_locked: true, cohort_id: null },
    { id: "@ann:4", title: "South cohort weekend: book by Friday", body: "Add your stay on the Trips page; the hut dinner has ten seats.", posted_by: memberKey(17), created_at: at(-2, 10), comments_locked: false, cohort_id: SOUTH },
  ];
  t.announcement_comments = [
    { id: "@anncomment:1", announcement_id: "@ann:1", member_id: memberKey(11), body: "Added mine. Anyone want to split a taxi from the airport?", created_at: at(-1, 13), updated_at: at(-1, 13) },
  ];

  // ---- Notifications for every member ----
  t.notifications = [];
  members.forEach((n) => {
    t.notifications.push(
      { id: `@notif:a:${n}`, member_id: memberKey(n), type: "announcement", body: "New announcement: Spring trip room list is open", link: "/announcements", read_at: null, created_at: at(-1, 9) },
      { id: `@notif:b:${n}`, member_id: memberKey(n), type: "topic_status", body: "A topic you voted on was taken to the program office.", link: "/topics", read_at: n % 2 ? null : at(-2), created_at: at(-3, 12) },
      { id: `@notif:c:${n}`, member_id: memberKey(n), type: "survey", body: "A new survey is open: Trip week preferences", link: "/surveys", read_at: at(-5), created_at: at(-6, 10) },
    );
  });

  // ---- Survey with questions, options and responses ----
  t.surveys = [
    { id: "@survey:1", title: "Trip week preferences", intro: "Two minutes. Helps us plan the spring trip.", status: "open", opens_at: at(-6), closes_at: at(9, 22), notified_at: at(-6), created_by: memberKey(2), created_at: at(-7), cohort_id: null },
    { id: "@survey:2", title: "How is the term going?", intro: "Anonymous pulse check.", status: "closed", opens_at: at(-40), closes_at: at(-26), notified_at: at(-40), created_by: memberKey(1), created_at: at(-41), cohort_id: NORTH },
  ];
  t.survey_questions = [
    { id: "@q:1", survey_id: "@survey:1", position: 1, group_label: null, kind: "single_select", prompt: "Which nights will you join the group dinner?", help: null, required: true, show_if_question_id: null, show_if_option_ids: null, required_if_question_id: null, required_if_option_ids: null, created_at: at(-7) },
    { id: "@q:2", survey_id: "@survey:1", position: 2, group_label: null, kind: "multi_select", prompt: "Which activities interest you?", help: "Pick any.", required: false, show_if_question_id: null, show_if_option_ids: null, required_if_question_id: null, required_if_option_ids: null, created_at: at(-7) },
    { id: "@q:3", survey_id: "@survey:1", position: 3, group_label: null, kind: "open_text", prompt: "Anything else we should know?", help: null, required: false, show_if_question_id: null, show_if_option_ids: null, required_if_question_id: null, required_if_option_ids: null, created_at: at(-7) },
    { id: "@q:4", survey_id: "@survey:2", position: 1, group_label: null, kind: "single_select", prompt: "How is your workload?", help: null, required: true, show_if_question_id: null, show_if_option_ids: null, required_if_question_id: null, required_if_option_ids: null, created_at: at(-41) },
  ];
  const opt = (q: number, i: number, label: string, exclusive = false) =>
    ({ id: `@opt:${q}:${i}`, question_id: `@q:${q}`, position: i, label, exclusive });
  t.survey_options = [
    opt(1, 1, "First night"), opt(1, 2, "Last night"), opt(1, 3, "Both"), opt(1, 4, "Neither"),
    opt(2, 1, "Lake walk"), opt(2, 2, "Museum visit"), opt(2, 3, "Cooking class"), opt(2, 4, "None of these", true),
    opt(4, 1, "Light"), opt(4, 2, "About right"), opt(4, 3, "Heavy"),
  ];
  t.survey_responses = [];
  t.survey_answers = [];
  members.forEach((n) => {
    if (n % 3 !== 0 && n > 2) {
      t.survey_responses.push({ survey_id: "@survey:1", member_id: memberKey(n), submitted_at: at(-5 + (n % 5)), updated_at: at(-5 + (n % 5)) });
      t.survey_answers.push(
        { survey_id: "@survey:1", member_id: memberKey(n), question_id: "@q:1", option_ids: [`@opt:1:${(n % 4) + 1}`], text_value: null },
        { survey_id: "@survey:1", member_id: memberKey(n), question_id: "@q:2", option_ids: [`@opt:2:${(n % 3) + 1}`], text_value: null },
      );
    }
    if (n % 4 !== 0 && sees(n, NORTH)) {
      t.survey_responses.push({ survey_id: "@survey:2", member_id: memberKey(n), submitted_at: at(-30), updated_at: at(-30) });
      t.survey_answers.push({ survey_id: "@survey:2", member_id: memberKey(n), question_id: "@q:4", option_ids: [`@opt:4:${(n % 3) + 1}`], text_value: null });
    }
  });

  // ---- Expertise exchange: 8 offers from classmates ----
  const offers = [
    "Negotiation in practice", "Pitching to investors", "Building a financial model", "Hiring your first team",
    "Product discovery interviews", "Public speaking for introverts", "Working with data in spreadsheets", "Running a remote team",
  ];
  t.exchange_boxes = offers.map((name, i) => ({
    id: `@box:${i + 1}`, name, kind: "expertise", subject_id: null,
    created_by: memberKey(((i * 3) % DEMO_MEMBER_COUNT) + 1), created_at: at(-30 + i), archived_at: null, archived_by: null,
  }));
  t.exchange_experts = offers.map((_, i) => ({ box_id: `@box:${i + 1}`, member_id: memberKey(((i * 3) % DEMO_MEMBER_COUNT) + 1), created_at: at(-30 + i) }));
  t.exchange_attendees = [];
  offers.forEach((_, i) => {
    members.forEach((n) => {
      if ((n + i * 2) % 5 !== 0) return;
      t.exchange_attendees.push({ box_id: `@box:${i + 1}`, member_id: memberKey(n), created_at: at(-20 + (n % 10)) });
    });
  });
  t.exchange_sessions = [
    { id: "@session:1", box_id: "@box:1", confirmed_date_id: "@xdate:1", meeting_platform: "zoom", meeting_url: "https://video.example/negotiation", status: "confirmed", sequence: 0, mode: "fixed", location: null, confirmed_by: memberKey(1), cancelled_at: null, cancelled_by: null, cancel_reason: null, rescheduled_from_date_id: null, created_at: at(-6), updated_at: at(-6) },
  ];
  t.exchange_dates = [
    { id: "@xdate:1", box_id: "@box:1", session_id: "@session:1", starts_at: at(8, 17), proposed_zone: "Europe/London", proposed_by: memberKey(1), withdrawn_at: null, created_at: at(-7) },
    { id: "@xdate:2", box_id: "@box:2", session_id: null, starts_at: at(10, 18), proposed_zone: "America/New_York", proposed_by: memberKey(4), withdrawn_at: null, created_at: at(-3) },
    { id: "@xdate:3", box_id: "@box:2", session_id: null, starts_at: at(13, 18), proposed_zone: "America/New_York", proposed_by: memberKey(4), withdrawn_at: null, created_at: at(-3) },
  ];
  t.exchange_votes = [];
  t.exchange_polls = [];
  t.exchange_session_log = [];
  t.exchange_session_rsvps = members.filter((n) => n % 3 === 1).map((n) => ({ session_id: "@session:1", member_id: memberKey(n), created_at: at(-4) }));
  t.exchange_box_meta = [];

  // ---- Scheduling: subjects (the same list for every cohort), working groups, sections ----
  const subj = (c: (typeof DEMO_COHORTS)[number], i: number) => `@subject:${c.code}:${i + 1}`;
  t.subjects = DEMO_COHORTS.flatMap((c) =>
    DEMO_SUBJECTS.map((x, i) => ({
      id: subj(c, i), name: x.name, code: x.code, created_at: at(-100),
      switch_enabled: x.switch_enabled, switches_per_student: 2, cohort_id: c.id,
    })),
  );
  // Three working groups in North, two in South.
  const groupCohort = (g: number) => (g <= 3 ? DEMO_COHORTS[0] : DEMO_COHORTS[1]);
  t.groups = range(5).map((g) => ({ id: `@group:${g}`, name: `Working group ${g}`, whatsapp_url: null, created_at: at(-90), cohort_id: groupCohort(g).id }));
  t.group_members = members.map((n) => ({
    group_id: `@group:${n <= 16 ? ((n - 1) % 3) + 1 : ((n - 17) % 2) + 4}`, member_id: memberKey(n), created_at: at(-90),
  }));
  t.group_subjects = range(5).map((g) => ({ group_id: `@group:${g}`, subject_id: subj(groupCohort(g), 0), created_at: at(-90) }));
  // One timeslot (F1/F2) per member for the year, on every switch-enabled
  // subject; member 8 differs by class, to show "mixed".
  const switchable = DEMO_SUBJECTS.map((x, i) => [x, i] as const).filter(([x]) => x.switch_enabled);
  t.member_sections = members.flatMap((n) =>
    switchable.map(([, i]) => ({
      member_id: memberKey(n), subject_id: subj(n <= 16 ? DEMO_COHORTS[0] : DEMO_COHORTS[1], i),
      section: n === 8 && i === 0 ? "F2" : n % 2 ? "F1" : "F2",
    })),
  );
  t.class_days = DEMO_COHORTS.flatMap((c, ci) =>
    [6, 13, 20].map((o, i) => ({
      id: `@classday:${c.code}:${i + 1}`, subject_id: subj(c, 1), date: day(o + ci), earlier_cap: 14, later_cap: 14,
      earlier_zoom_url: null, later_zoom_url: null, created_at: at(-60),
    })),
  );
  t.switch_requests = [
    { id: "@switch:1", member_id: memberKey(5), class_day_id: "@classday:north:1", from_section: "F1", to_section: "F2", status: "pending", decided_by: null, decided_at: null, created_at: at(-1) },
  ];
  t.timeslot_polls = [
    { id: "@poll:1", title: "F1 class time", section: "F1", tz: "Europe/London", current_start: "09:00", duration_min: 180, shift_min: 120, step_min: 30, is_open: true, response_due: day(5), created_at: at(-8), created_by: memberKey(1), cohort_id: NORTH },
  ];
  t.timeslot_responses = [];

  // ---- Resources (links only), feedback ----
  t.resources = [
    { id: "@res:1", course: "General", title: "Trip packing list (shared doc)", file_path: null, url: "https://docs.example/packing-list", uploaded_by: memberKey(1), created_at: at(-9), exchange_box_id: null, exchange_session_id: null, kind: "notes", cohort_id: null },
    { id: "@res:2", course: "General", title: "Group project planning template", file_path: null, url: "https://docs.example/project-template", uploaded_by: memberKey(10), created_at: at(-15), exchange_box_id: null, exchange_session_id: null, kind: "other", cohort_id: NORTH },
  ];
  t.feedback = [
    { id: "@feedback:1", member_id: memberKey(14), body: "Could the calendar show trip events in a different color?", screenshot_path: null, status: "open", created_at: at(-2), cohort_id: NORTH },
    { id: "@feedback:2", member_id: memberKey(21), body: "A way to find classmates from the other cohort in the same city would be great.", screenshot_path: null, status: "open", created_at: at(-1), cohort_id: SOUTH },
  ];
  return t;
}
