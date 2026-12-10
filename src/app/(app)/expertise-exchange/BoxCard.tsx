"use client";

import { useId, useState, useTransition } from "react";
import { formatDateForViewer, iconForBox, isValidWhatsappUrl } from "@/lib/expertise-exchange";
import type { NextSessionChip } from "@/lib/expertise-exchange-ui";
import type { ExchangeBoxKind } from "@/lib/db/types";
import {
  archiveBox,
  clearVotingDeadline,
  deleteBox,
  removeSessionMaterial,
  restoreBox,
  setBoxWhatsapp,
  setVotingDeadline,
  toggleFollow,
  toggleExpert,
  type ActionState,
} from "./actions";
import {
  AddMaterialForm,
  SessionTimeline,
  type DateVM,
  type MaterialVM,
  type SessionVM,
} from "./SessionTimeline";

export type { DateVM, MaterialVM, SessionVM };

/**
 * A topic — a standing circle that accumulates sessions over time. Collapsed by
 * default to a compact summary (POR §8); expanding reveals the session timeline,
 * materials and expert controls.
 */
export type BoxVM = {
  id: string;
  name: string;
  kind: ExchangeBoxKind;
  displayTitle: string;
  /** For squads: the course this study group is for. */
  subjectName: string | null;
  expertNames: string[];
  /** Members following the topic (`exchange_attendees`, re-labeled in v4). */
  followerNames: string[];
  amExpert: boolean;
  /** Whether the viewer follows this topic (was `amAttendee`). */
  amFollowing: boolean;
  /** Voting + scheduled sessions (and cancellations still worth re-booking). */
  liveSessions: SessionVM[];
  /** Completed / long-gone sessions, collapsed below the live ones. */
  pastSessions: SessionVM[];
  /** Candidate dates with no session yet — pre-v4 rows waiting to be adopted. */
  unfiledDates: DateVM[];
  /** ISO UTC voting deadline, or null. */
  votingDeadline: string | null;
  /** True when the deadline is in the past. */
  votingClosed: boolean;
  /** Every material on this topic (per-session ones also show on their session). */
  materials: MaterialVM[];
  /** Optional per-topic group chat invite (`exchange_box_meta`), or null. */
  whatsappUrl: string | null;
  /** Soft-deleted: hidden from the live lists, restorable from the shelf. */
  archived: boolean;
  /** Expert-of-topic or admin — may set/clear the group chat link. */
  canManageWhatsapp: boolean;
  /** Creator or admin — may archive/restore. Hard delete stays admin-only. */
  canArchive: boolean;
  /** What the collapsed card promises next — derived by `nextSessionChip`. */
  nextSession: NextSessionChip;
};

const label10 = "text-[10.5px] font-bold uppercase tracking-wide text-[#9AA2A6]";
const inputCls =
  "w-full rounded-lg border border-[#D6DBDE] bg-[#FAFAFB] px-3 py-2 text-sm text-[#0E151B] outline-none focus:border-[#023069]";

export function BoxCard({
  box,
  viewerZone,
  isAdmin,
}: {
  box: BoxVM;
  /** The viewer's profile timezone (empty string if unset). */
  viewerZone: string;
  isAdmin: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [toast, setToast] = useState<ActionState>({});
  const [expanded, setExpanded] = useState(false);
  const bodyId = `${useId()}-body`;

  const displayZone = viewerZone || "Europe/Paris";
  const squad = box.kind === "squad";
  const headerBg = squad ? "bg-[#F1ECFB]" : "bg-[#EAF2FC]";
  const titleColor = squad ? "text-[#5B21B6]" : "text-[#1E3A8A]";
  const chipCls = squad ? "bg-[#DDD6FE] text-[#5B21B6]" : "bg-[#DBEAFE] text-[#1E3A8A]";

  function run(fn: () => Promise<ActionState>) {
    if (pending) return;
    startTransition(async () => {
      setToast(await fn());
    });
  }

  // Past sessions lead the material-filing picker: a recording almost always
  // belongs to the session that just happened.
  const filingOptions = [...box.pastSessions, ...box.liveSessions];

  return (
    <article className="flex flex-col rounded-2xl border border-[#E5E9EB] bg-white shadow-sm transition-shadow hover:shadow-md">
      <header className={`flex items-center gap-2 rounded-t-2xl px-5 py-4 ${headerBg}`}>
        <span className="text-xl" aria-hidden>
          {iconForBox(box.name, box.kind)}
        </span>
        <h3 className={`flex-1 font-display text-[15px] font-semibold ${titleColor}`}>
          {box.displayTitle}
          {squad && box.subjectName ? (
            <span className="ml-1 text-xs font-normal opacity-70">· study group</span>
          ) : null}
        </h3>
        {box.whatsappUrl ? (
          <a
            href={box.whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open this topic's group chat"
            className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-[#043878] hover:bg-white"
          >
            💬 Group chat
          </a>
        ) : null}
        {box.archived ? (
          <span className="shrink-0 rounded-full bg-white/70 px-2 py-0.5 text-[11px] font-semibold text-[#5A656B]">
            Archived
          </span>
        ) : null}
        {box.canArchive || isAdmin ? (
          <TopicMenu box={box} isAdmin={isAdmin} pending={pending} run={run} />
        ) : null}
      </header>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <CardSummary box={box} viewerZone={displayZone} chipCls={chipCls} />

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-controls={bodyId}
          className="flex items-center gap-1.5 self-start text-xs font-semibold text-[#023069] hover:underline"
        >
          {expanded ? "Hide details" : "Sessions & details"}
          <span aria-hidden>{expanded ? "▴" : "▾"}</span>
        </button>

        {expanded ? (
          <div id={bodyId} className="flex flex-col gap-4 border-t border-[#EEF1F2] pt-4">
            {/* Experts */}
            <section>
              <p className={label10}>Expert{box.expertNames.length === 1 ? "" : "s"}</p>
              {box.expertNames.length ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {box.expertNames.map((n, i) => (
                    <span
                      key={`${n}-${i}`}
                      className={`rounded-full px-2.5 py-1 text-xs font-medium ${chipCls}`}
                    >
                      ★ {n}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm italic text-[#9AA2A6]">No expert yet. Be the first!</p>
              )}
            </section>

            {/* The session timeline: upcoming/voting up top, past ones collapsed */}
            <SessionTimeline
              boxId={box.id}
              live={box.liveSessions}
              past={box.pastSessions}
              unfiledDates={box.unfiledDates}
              amExpert={box.amExpert}
              expertCount={box.expertNames.length}
              followerCount={box.followerNames.length}
              votingClosed={box.votingClosed}
              viewerZone={displayZone}
              pending={pending}
              run={run}
            />

            {/* Voting deadline (topic-level, expert-only) */}
            {box.amExpert ? (
              <VotingDeadlineControls
                box={box}
                viewerZone={displayZone}
                pending={pending}
                run={run}
              />
            ) : null}

            {/* Group chat link (topic-level, expert/admin) */}
            {box.canManageWhatsapp ? (
              <WhatsappControls box={box} pending={pending} run={run} />
            ) : null}

            {/* Topic materials (recordings, slides) — any member can add */}
            <section>
              <p className={label10}>Materials</p>
              {box.materials.length ? (
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {box.materials.map((m) => (
                    <li key={m.id} className="flex items-center gap-2 text-sm">
                      <a
                        href={m.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-w-0 flex-1 truncate text-[#023069] underline"
                      >
                        🎬 {m.title}
                      </a>
                      {m.canRemove ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => run(() => removeSessionMaterial(m.id))}
                          aria-label="Remove material"
                          className="shrink-0 text-xs text-[#9AA2A6] hover:text-[#C0392B] disabled:opacity-60"
                        >
                          ✕
                        </button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-sm italic text-[#9AA2A6]">
                  No recordings or materials yet.
                </p>
              )}
              <AddMaterialForm
                boxId={box.id}
                sessions={filingOptions}
                pending={pending}
                run={run}
                viewerZone={displayZone}
              />
            </section>

            {/* Followers */}
            <section>
              <p className={label10}>Following ({box.followerNames.length})</p>
              {box.followerNames.length ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {box.followerNames.map((n, i) => (
                    <span
                      key={`${n}-${i}`}
                      className="rounded-full bg-[#EEF1F2] px-2.5 py-1 text-xs text-[#5A656B]"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm italic text-[#9AA2A6]">No one following yet.</p>
              )}
            </section>
          </div>
        ) : null}

        {/* Actions (pushed to the bottom so cards align) */}
        <div className="mt-auto flex flex-wrap gap-2 border-t border-[#EEF1F2] pt-4">
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => toggleFollow(box.id))}
            title={
              box.amFollowing
                ? "Stop following — you'll no longer hear about new sessions"
                : "Get told when this topic schedules a session (RSVP for the invite)"
            }
            aria-pressed={box.amFollowing}
            className={
              box.amFollowing
                ? "rounded-lg border border-[#A7D7F3] bg-[#ECF7FD] px-3 py-2 text-sm font-semibold text-[#043878] hover:bg-[#D1EDFA] disabled:opacity-60"
                : "rounded-lg border border-[#A7D7F3] bg-[#D1EDFA] px-3 py-2 text-sm font-semibold text-[#043878] hover:brightness-95 disabled:opacity-60"
            }
          >
            {box.amFollowing ? "✓ Following" : "Follow"}
          </button>

          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (box.amExpert) {
                run(() => toggleExpert(box.id));
              } else if (
                window.confirm(`Register yourself as an expert in "${box.displayTitle}"?`)
              ) {
                run(() => toggleExpert(box.id));
              }
            }}
            className={
              box.amExpert
                ? "rounded-lg border border-[#D6DBDE] px-3 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2] disabled:opacity-60"
                : `rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60 ${chipCls} hover:brightness-95`
            }
          >
            {box.amExpert ? "Remove me as expert" : "I'm an expert in this"}
          </button>
        </div>

        {toast.message ? (
          <span
            aria-live="polite"
            className={`text-xs ${toast.ok ? "text-[#023069]" : "text-[#C0392B]"}`}
          >
            {toast.message}
          </span>
        ) : null}
      </div>
    </article>
  );
}

/**
 * The collapsed card: everything you need to decide whether to open it. Kept to
 * one chip row plus one counts line so collapsed cards read as uniform in the
 * masonry — the whole point of collapsing them.
 */
function CardSummary({
  box,
  viewerZone,
  chipCls,
}: {
  box: BoxVM;
  viewerZone: string;
  chipCls: string;
}) {
  const kindLabel = box.kind === "squad" ? "Study squad" : "Expertise";
  const context = box.subjectName ? `${box.subjectName} · ${kindLabel}` : kindLabel;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${chipCls}`}>
          {context}
        </span>
        <NextSessionBadge
          chip={box.nextSession}
          pastCount={box.pastSessions.length}
          viewerZone={viewerZone}
        />
      </div>
      <p className="text-xs text-[#5A656B]">
        ★ {box.expertNames.length} expert{box.expertNames.length === 1 ? "" : "s"} ·{" "}
        {box.followerNames.length} following
        {box.pastSessions.length ? ` · ${box.pastSessions.length} held` : ""}
      </p>
    </div>
  );
}

/** The "what's next" chip. `none` splits on whether the topic has ever met. */
function NextSessionBadge({
  chip,
  pastCount,
  viewerZone,
}: {
  chip: NextSessionChip;
  pastCount: number;
  viewerZone: string;
}) {
  const neutral =
    "rounded-full bg-[#EEF1F2] px-2 py-0.5 text-[11px] font-semibold text-[#5A656B]";

  if (chip.kind === "scheduled") {
    const fmt = formatDateForViewer(chip.startsAt, viewerZone, chip.proposedZone || viewerZone);
    return (
      <span className="rounded-full bg-[#D1EDFA] px-2 py-0.5 text-[11px] font-semibold text-[#043878]">
        📅 {fmt.primary.replace(" (your time)", "")}
      </span>
    );
  }
  if (chip.kind === "voting") {
    return (
      <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[11px] font-semibold text-[#92400E]">
        🗳 Voting on {chip.dateCount} date{chip.dateCount === 1 ? "" : "s"}
      </span>
    );
  }
  if (chip.kind === "gathering") {
    return <span className={neutral}>🗳 Gathering dates</span>;
  }
  return <span className={neutral}>{pastCount ? "No session booked" : "No sessions yet"}</span>;
}

/**
 * The voting deadline is topic-level (one `exchange_polls` row per box), so it
 * lives on the card rather than inside any one session.
 */
function VotingDeadlineControls({
  box,
  viewerZone,
  pending,
  run,
}: {
  box: BoxVM;
  viewerZone: string;
  pending: boolean;
  run: (fn: () => Promise<ActionState>) => void;
}) {
  const [deadlineDt, setDeadlineDt] = useState("");

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-[#EEF1F2] bg-[#FAFAFB] p-3">
      <p className={label10}>Voting deadline</p>
      <p className="text-xs text-[#5A656B]">
        {box.votingDeadline
          ? box.votingClosed
            ? "Voting has closed for this topic."
            : "Voting is open until the date below."
          : "No voting deadline set."}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          type="datetime-local"
          value={deadlineDt}
          onChange={(e) => setDeadlineDt(e.target.value)}
          aria-label="Voting deadline"
          className={`${inputCls} max-w-[16rem]`}
        />
        <button
          type="button"
          disabled={pending || !deadlineDt}
          onClick={() =>
            run(async () => {
              const r = await setVotingDeadline(box.id, deadlineDt, viewerZone);
              if (r.ok) setDeadlineDt("");
              return r;
            })
          }
          className="rounded-lg border border-[#D6DBDE] px-3 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2] disabled:opacity-60"
        >
          {box.votingDeadline ? "Move deadline" : "Set deadline"}
        </button>
        {box.votingDeadline ? (
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => clearVotingDeadline(box.id))}
            className="rounded-lg px-2 py-2 text-xs text-[#9AA2A6] hover:text-[#C0392B] disabled:opacity-60"
          >
            Clear
          </button>
        ) : null}
      </div>
    </section>
  );
}

/**
 * The per-topic group chat link (POR §5.4/§6). Written to `exchange_box_meta`,
 * not `exchange_boxes`, so any expert can set it without holding UPDATE on the
 * topic itself. `isValidWhatsappUrl` only gates the button — the server
 * re-validates and is authoritative.
 */
function WhatsappControls({
  box,
  pending,
  run,
}: {
  box: BoxVM;
  pending: boolean;
  run: (fn: () => Promise<ActionState>) => void;
}) {
  const [url, setUrl] = useState(box.whatsappUrl ?? "");
  const fieldId = `${useId()}-whatsapp`;

  const trimmed = url.trim();
  const unchanged = trimmed === (box.whatsappUrl ?? "").trim();
  const canSave = !pending && !unchanged && isValidWhatsappUrl(trimmed);

  return (
    <section className="flex flex-col gap-2 rounded-xl border border-[#EEF1F2] bg-[#FAFAFB] p-3">
      <label className={label10} htmlFor={fieldId}>
        Group chat link
      </label>
      <p className="text-xs text-[#5A656B]">
        {box.whatsappUrl
          ? "Shown as 💬 Group chat on the card. Anyone in the topic can open it."
          : "Optional — paste a WhatsApp (or Signal, or any group chat) invite for this topic."}
      </p>
      <div className="flex flex-wrap gap-2">
        <input
          id={fieldId}
          type="url"
          inputMode="url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://chat.whatsapp.com/…"
          className={`${inputCls} max-w-[18rem]`}
        />
        <button
          type="button"
          disabled={!canSave}
          onClick={() => run(() => setBoxWhatsapp(box.id, trimmed))}
          className="rounded-lg border border-[#D6DBDE] px-3 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2] disabled:opacity-60"
        >
          {box.whatsappUrl ? "Update link" : "Save link"}
        </button>
        {box.whatsappUrl ? (
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              run(async () => {
                const r = await setBoxWhatsapp(box.id, "");
                if (r.ok) setUrl("");
                return r;
              })
            }
            className="rounded-lg px-2 py-2 text-xs text-[#9AA2A6] hover:text-[#C0392B] disabled:opacity-60"
          >
            Remove
          </button>
        ) : null}
      </div>
      {trimmed && !isValidWhatsappUrl(trimmed) ? (
        <p className="text-xs text-[#C0392B]">Needs to be a full https:// link.</p>
      ) : null}
    </section>
  );
}

/**
 * The card's `⋯` menu (POR §8 #1). Archive is the reversible primary and is
 * offered to the topic's creator or an admin; "Delete permanently" is admin-only
 * and asks once more (a browser confirm, as "register as expert" does) because
 * it cascades sessions, dates, votes and materials.
 */
function TopicMenu({
  box,
  isAdmin,
  pending,
  run,
}: {
  box: BoxVM;
  isAdmin: boolean;
  pending: boolean;
  run: (fn: () => Promise<ActionState>) => void;
}) {
  const [open, setOpen] = useState(false);
  const menuId = `${useId()}-menu`;

  const close = () => setOpen(false);

  return (
    <div
      className="relative shrink-0"
      onKeyDown={(e) => {
        if (e.key === "Escape" && open) {
          e.stopPropagation();
          close();
        }
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) close();
      }}
    >
      <button
        type="button"
        disabled={pending}
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label={`Manage "${box.displayTitle}"`}
        title="Archive or delete this topic"
        className="rounded-md px-1.5 py-0.5 text-sm text-[#9AA2A6] hover:bg-white/60 hover:text-[#0E151B] disabled:opacity-60"
      >
        ⋯
      </button>

      {open ? (
        <div
          id={menuId}
          role="dialog"
          aria-label={`Manage "${box.displayTitle}"`}
          className="absolute right-0 z-10 mt-1 flex w-64 flex-col gap-2 rounded-xl border border-[#E5E9EB] bg-white p-3 text-left shadow-lg"
        >
          {box.canArchive ? (
            box.archived ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => restoreBox(box.id))}
                className="rounded-lg border border-[#A7D7F3] bg-[#D1EDFA] px-3 py-2 text-sm font-semibold text-[#043878] hover:brightness-95 disabled:opacity-60"
              >
                Restore topic
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => run(() => archiveBox(box.id))}
                  className="rounded-lg border border-[#D6DBDE] px-3 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2] disabled:opacity-60"
                >
                  Archive topic
                </button>
                <p className="text-xs text-[#9AA2A6]">
                  Hides it from the lists. Nothing is lost — you can restore it from the
                  Archived shelf in Browse.
                </p>
              </>
            )
          ) : null}

          {isAdmin ? (
            <div className="flex flex-col gap-1.5 border-t border-[#EEF1F2] pt-2">
              <p className="text-xs text-[#C0392B]">
                Delete permanently removes every session, date, vote and material.
              </p>
              <button
                type="button"
                disabled={pending}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete "${box.displayTitle}" for good? Its sessions, votes and materials go too. This can't be undone.`,
                    )
                  ) {
                    run(() => deleteBox(box.id));
                  }
                }}
                className="rounded-lg border border-[#FCA5A5] bg-[#FEF2F2] px-3 py-2 text-sm font-semibold text-[#C0392B] hover:bg-[#FEE2E2] disabled:opacity-50"
              >
                Delete permanently
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
