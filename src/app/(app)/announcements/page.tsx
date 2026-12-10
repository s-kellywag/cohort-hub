import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { getAnnouncements } from "@/lib/announcements";
import { displayName } from "@/lib/display";
import type { AnnouncementCommentRow, CohortMemberRow } from "@/lib/db/types";
import { PostAnnouncementForm } from "./PostAnnouncementForm";
import { Comments, type CommentVM } from "./Comments";
import { deleteAnnouncement, setCommentsLock } from "./actions";

export const metadata = { title: "Announcements" };

export default async function AnnouncementsPage() {
  const member = await requirePageEnabled("/announcements");
  const isAdmin = member.role === "admin";
  const announcements = await getAnnouncements();

  // Comments for these announcements + cohort names for attribution.
  const supabase = await createClient();
  const ids = announcements.map((a) => a.id);
  const [{ data: commentData }, { data: nameData }] = await Promise.all([
    ids.length
      ? supabase
          .from("announcement_comments")
          .select("id, announcement_id, member_id, body, created_at, updated_at")
          .in("announcement_id", ids)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] as AnnouncementCommentRow[] }),
    supabase.from("cohort_members").select("id, name"),
  ]);

  const comments = (commentData ?? []) as AnnouncementCommentRow[];
  const nameById = new Map(
    ((nameData ?? []) as Pick<CohortMemberRow, "id" | "name">[]).map((r) => [
      r.id,
      displayName({ name: r.name, email: "" }),
    ]),
  );
  const commentsByAnnouncement = new Map<string, CommentVM[]>();
  for (const c of comments) {
    const vm: CommentVM = {
      id: c.id,
      authorName: nameById.get(c.member_id) ?? "A classmate",
      body: c.body,
      createdAt: c.created_at,
      updatedAt: c.updated_at,
      isMine: c.member_id === member.id,
    };
    commentsByAnnouncement.set(c.announcement_id, [
      ...(commentsByAnnouncement.get(c.announcement_id) ?? []),
      vm,
    ]);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Announcements</h1>
          <p className="mt-1 text-sm text-[#5A656B]">
            Updates from your class reps and admins.
          </p>
        </div>
        {isAdmin ? <PostAnnouncementForm /> : null}
      </div>

      {announcements.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          No announcements yet.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {announcements.map((a) => (
            <li key={a.id} className="rounded-2xl border border-[#F0E3CE] bg-[#FBF6EE] p-6">
              <div className="flex items-start justify-between gap-3">
                <h2 className="font-display font-semibold text-[#0E151B]">📣 {a.title}</h2>
                {isAdmin ? (
                  <div className="flex shrink-0 items-center gap-3">
                    <form action={setCommentsLock}>
                      <input type="hidden" name="id" value={a.id} />
                      <input type="hidden" name="locked" value={a.comments_locked ? "false" : "true"} />
                      <button className="text-xs text-[#B0792E] hover:text-[#8a5f23]">
                        {a.comments_locked ? "Unlock comments" : "Lock comments"}
                      </button>
                    </form>
                    <form action={deleteAnnouncement}>
                      <input type="hidden" name="id" value={a.id} />
                      <button className="text-xs text-[#C0392B] hover:text-[#a32f22]">
                        Delete
                      </button>
                    </form>
                  </div>
                ) : null}
              </div>
              <p className="mt-1 text-xs text-[#B79A6A]">
                {new Date(a.created_at).toLocaleString()}
              </p>
              <p className="mt-2 whitespace-pre-wrap text-sm text-[#1E262C]">{a.body}</p>

              <Comments
                announcementId={a.id}
                locked={a.comments_locked}
                isAdmin={isAdmin}
                comments={commentsByAnnouncement.get(a.id) ?? []}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
