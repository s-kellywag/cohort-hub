/**
 * Shared database types.
 *
 * For Phase 0 we hand-write the row shapes we touch. Once the schema settles we
 * can generate a full `Database` type from Supabase (`supabase gen types`) and
 * swap it in here without changing call sites.
 */

export type Role = "member" | "admin";
export type AllowlistStatus = "active" | "revoked";

export interface MemberRow {
  id: string; // = auth.users.id
  email: string;
  name: string | null;
  role: Role;
  created_at: string;
  archived_at: string | null;
  lms_ics_url: string | null;
  calendar_token: string;
  whatsapp: string | null;
  /** IANA timezone name, e.g. "Europe/Paris". Null until the member sets it. */
  timezone: string | null;
  /** Optional free-text "based in" label shown next to their timezone. */
  home_city: string | null;
  /** Optional usual-availability window as local hour-of-day [0..24); null = unset. */
  work_start: number | null;
  work_end: number | null;
  /** The member's cohort (multi-cohort build). */
  cohort_id: string;
  /** The hub owner (usually whoever runs the deployment): sees and manages every cohort. */
  is_owner: boolean;
  /** Who sees their WhatsApp number: own cohort, all cohorts, or the chosen ones. */
  whatsapp_scope: "own" | "all" | "chosen";
  whatsapp_cohorts: string[];
}

export interface AllowlistRow {
  email: string;
  role: Role;
  status: AllowlistStatus;
  invited_by: string | null;
  created_at: string;
}

export interface KeyDateRow {
  id: string;
  title: string;
  course: string | null;
  date: string; // YYYY-MM-DD
  type: string | null;
  is_residential: boolean;
  created_at: string;
  /** null = every cohort (the whole program). */
  cohort_id?: string | null;
}

export interface ResidentialRow {
  id: string;
  name: string;
  location: string | null;
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  sort_order: number;
  created_at: string;
  /** null = every cohort (e.g. shared electives). */
  cohort_id?: string | null;
}

export interface EventRow {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  starts_at: string; // ISO
  ends_at: string | null; // ISO
  is_virtual: boolean;
  created_by: string;
  created_at: string;
  whatsapp: string | null;
}

export type RsvpStatus = "going" | "maybe" | "declined";
export type RsvpSubjectType = "event" | "residential_event";

export interface RsvpRow {
  id: string;
  subject_type: RsvpSubjectType;
  subject_id: string;
  member_id: string;
  status: RsvpStatus;
  created_at: string;
}

export interface StayRow {
  id: string;
  residential_id: string;
  member_id: string;
  place: string;
  check_in: string | null;
  check_out: string | null;
  open_to_share: boolean;
  notes: string | null;
  created_at: string;
}

export interface ResidentialEventRow {
  id: string;
  residential_id: string;
  title: string;
  description: string | null;
  place: string | null;
  starts_at: string;
  headcount_cap: number | null;
  created_by: string;
  created_at: string;
  whatsapp: string | null;
}

/** Member-visible names view (id + name + optional WhatsApp). */
export interface CohortMemberRow {
  id: string;
  name: string | null;
  whatsapp: string | null;
}

/** Member-visible scheduling profile view (cohort_member_profiles). No email/role. */
export interface CohortMemberProfileRow {
  id: string;
  name: string | null;
  timezone: string | null;
  home_city: string | null;
  work_start: number | null;
  work_end: number | null;
}

/** A subject/course working groups can be assigned to. */
export interface SubjectRow {
  id: string;
  name: string;
  code: string | null;
  created_at: string;
  /** Class-timeslot switching config (see member_sections / class_days). */
  switch_enabled: boolean;
  switches_per_student: number;
}

export type Section = "F1" | "F2";

/** A member's section (F1/F2) for a given subject. */
export interface MemberSectionRow {
  member_id: string;
  subject_id: string;
  section: Section;
}

/** A class day with an earlier (F1) and later (F2) slot. Admin-only (holds Zoom links). */
export interface ClassDayRow {
  id: string;
  subject_id: string;
  date: string; // YYYY-MM-DD
  earlier_cap: number;
  later_cap: number;
  earlier_zoom_url: string | null;
  later_zoom_url: string | null;
  created_at: string;
}

/** Member-visible class day (class_days_member view) — no Zoom links. */
export interface ClassDayMemberRow {
  id: string;
  subject_id: string;
  date: string;
  earlier_cap: number;
  later_cap: number;
}

export type SwitchStatus = "pending" | "approved" | "denied" | "cancelled";

export interface SwitchRequestRow {
  id: string;
  member_id: string;
  class_day_id: string;
  from_section: Section;
  to_section: Section;
  status: SwitchStatus;
  decided_by: string | null;
  decided_at: string | null;
  created_at: string;
}

/** A working group (4-6 people), assigned by academic admin; may span subjects. */
export interface GroupRow {
  id: string;
  name: string;
  whatsapp_url: string | null;
  created_at: string;
}

export interface GroupMemberRow {
  group_id: string;
  member_id: string;
  created_at: string;
}

export interface GroupSubjectRow {
  group_id: string;
  subject_id: string;
  created_at: string;
}

export type TopicStatus =
  | "Raised"
  | "Under discussion"
  | "Taken to admin"
  | "Resolved";

/** Pseudonymous topic row from `topics_feed` — note: NO author field. */
export interface TopicFeedRow {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  status: TopicStatus;
  outcome: string | null;
  meeting_id: string | null;
  voting_open: boolean;
  vote_options: string[];
  created_at: string;
  vote_count: number;
  comment_count: number;
}

export interface AdminMeetingRow {
  id: string;
  title: string;
  meeting_date: string | null;
  notes: string | null;
  created_at: string;
}

export interface VoteRow {
  topic_id: string;
  member_id: string;
  choice: string;
  created_at: string;
}

/** Pseudonymous comment row from `comments_feed` — NO member_id. */
export interface CommentFeedRow {
  id: string;
  topic_id: string;
  body: string;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  member_id: string;
  type: string;
  body: string;
  link: string | null;
  read_at: string | null;
  created_at: string;
}

export interface AnnouncementRow {
  id: string;
  title: string;
  body: string;
  posted_by: string | null;
  created_at: string;
  comments_locked: boolean;
}

export interface AnnouncementCommentRow {
  id: string;
  announcement_id: string;
  member_id: string;
  body: string;
  created_at: string;
  updated_at: string | null;
}

/** A class-time preference poll for a section. */
export interface TimeslotPollRow {
  id: string;
  title: string;
  section: Section | null;
  tz: string;
  current_start: string; // 'HH:MM' in tz
  duration_min: number;
  shift_min: number;
  step_min: number;
  is_open: boolean;
  response_due: string | null; // YYYY-MM-DD, optional
  created_at: string;
}

export interface TimeslotResponseRow {
  poll_id: string;
  member_id: string;
  current_ok: boolean;
  avail_start: string | null; // 'HH:MM' local
  avail_end: string | null;
  avail_tz: string | null;
  comment: string | null; // optional free text, ≤300 chars
  created_at: string;
  updated_at: string | null;
}

export type FeedbackStatus = "open" | "resolved";

export interface FeedbackRow {
  id: string;
  member_id: string;
  body: string;
  screenshot_path: string | null;
  status: FeedbackStatus;
  created_at: string;
}

export interface ResourceRow {
  id: string;
  course: string;
  title: string;
  /** Set for uploaded files (served from the private bucket); null for links. */
  file_path: string | null;
  /** Set for link resources (e.g. a Google Drive URL); null for uploaded files. */
  url: string | null;
  uploaded_by: string | null;
  created_at: string;
  /** Set when this resource is a material attached to an Expertise Exchange box. */
  exchange_box_id?: string | null;
  /** Set when the material belongs to one specific session of that box. */
  exchange_session_id?: string | null;
  /**
   * Fixed grouping tag inside a course bucket (slides/reading/recording/notes/
   * exam_prep/other). Widened to `string` because legacy/unknown values must
   * degrade to "other" rather than fail — see `resourceKindMeta`.
   */
  kind: string;
}

// ---- Expertise Exchange (peer-to-peer session scheduler) ----

export type ExchangeBoxKind = "expertise" | "squad";

export interface ExchangeBoxRow {
  id: string;
  name: string;
  kind: ExchangeBoxKind;
  /** For squads: the course/subject this study group is for. Null for expertise. */
  subject_id: string | null;
  created_by: string | null;
  created_at: string;
  /** Soft delete: set when archived (reversible). Null = live. */
  archived_at?: string | null;
  archived_by?: string | null;
}

/**
 * Expert-writable topic extras, in their own table so setting them never needs
 * UPDATE on `exchange_boxes` (any member can self-declare expert; boxes stay
 * rename-locked to admins). Mirrors `ExchangePollRow`.
 */
export interface ExchangeBoxMetaRow {
  box_id: string;
  /** Optional per-topic group chat, e.g. https://chat.whatsapp.com/… */
  whatsapp_url: string | null;
  set_by: string | null;
  updated_at: string;
}

/** Join row: a member is an expert of / registered to a box. Same shape both. */
export interface ExchangeMembershipRow {
  box_id: string;
  member_id: string;
  created_at: string;
}

export interface ExchangeDateRow {
  id: string;
  box_id: string;
  starts_at: string; // ISO UTC instant
  proposed_zone: string; // IANA zone the date was proposed from
  proposed_by: string | null;
  created_at: string;
  /** Set when a proposer/admin withdrew this candidate (votes preserved). */
  withdrawn_at?: string | null;
  /**
   * The session this candidate belongs to. Null = a candidate for the topic's
   * NEXT session (not yet attached), so each session votes on its own slate.
   */
  session_id?: string | null;
}

/** Vote preference: 2 = ⭐ works/preferred, 1 = 〰️ if needed, 0 = ⛔ can't. */
export type ExchangePreference = 0 | 1 | 2;

export interface ExchangeVoteRow {
  date_id: string;
  member_id: string;
  preference: ExchangePreference;
  created_at: string;
  /** Denormalised copy of the date's session_id, for cheap per-session tallies. */
  session_id?: string | null;
}

/** One optional "voting closes at" per box (expert/admin-set). */
export interface ExchangePollRow {
  box_id: string;
  voting_deadline_at: string | null;
  set_by: string | null;
  updated_at: string;
}

export type ExchangeMeetingPlatform = "teams" | "zoom" | "other";

/** Stored session status. `voting` = no row; `completed` is derived (past + confirmed). */
export type ExchangeSessionStatus = "confirmed" | "cancelled";

/** How the session was booked: vote on dates / set a fixed time / log a past one. */
export type ExchangeSessionMode = "voted" | "fixed" | "logged";

export interface ExchangeSessionRow {
  /** Own PK since v4 — a topic (box) has MANY sessions over time. */
  id: string;
  box_id: string;
  mode: ExchangeSessionMode;
  confirmed_date_id: string | null;
  meeting_platform: ExchangeMeetingPlatform;
  /** Null for in-person sessions, or when the link isn't known yet. */
  meeting_url: string | null;
  /** Free-text venue for in-person sessions. */
  location: string | null;
  confirmed_by: string | null;
  status: ExchangeSessionStatus;
  /** iCalendar SEQUENCE — bumped on every mutation so invites supersede cleanly. */
  sequence: number;
  cancelled_at: string | null;
  cancelled_by: string | null;
  cancel_reason: string | null;
  rescheduled_from_date_id: string | null;
  created_at: string;
  updated_at: string;
}

export type ExchangeSessionLogAction =
  | "confirmed"
  | "rescheduled"
  | "cancelled"
  | "rebooked";

export interface ExchangeSessionLogRow {
  id: string;
  box_id: string;
  action: ExchangeSessionLogAction;
  from_date_id: string | null;
  to_date_id: string | null;
  meeting_platform: ExchangeMeetingPlatform | null;
  meeting_url: string | null;
  actor_id: string | null;
  reason: string | null;
  sequence: number;
  created_at: string;
}

/**
 * Per-session RSVP ("I'll join"). Distinct from `exchange_attendees`, which is
 * now topic-level *following* (interest + notifications). RSVPs drive the
 * headcount and the calendar-invite recipient list.
 */
export interface ExchangeSessionRsvpRow {
  session_id: string;
  member_id: string;
  created_at: string;
}

/** A one-time survey. */
export interface SurveyRow {
  id: string;
  title: string;
  intro: string | null;
  status: "draft" | "open" | "closed";
  opens_at: string | null;
  closes_at: string | null;
  notified_at: string | null;
  created_by: string | null;
  created_at: string;
}

export interface SurveyQuestionRow {
  id: string;
  survey_id: string;
  position: number;
  group_label: string | null;
  kind: "text" | "open_text" | "single_select" | "multi_select";
  prompt: string;
  help: string | null;
  required: boolean;
  show_if_question_id: string | null;
  show_if_option_ids: string[] | null;
  required_if_question_id: string | null;
  required_if_option_ids: string[] | null;
  created_at: string;
}

export interface SurveyOptionRow {
  id: string;
  question_id: string;
  position: number;
  label: string;
  exclusive: boolean;
}

export interface SurveyResponseRow {
  survey_id: string;
  member_id: string;
  submitted_at: string;
  updated_at: string;
}
