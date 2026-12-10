import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import { nameMap } from "@/lib/display";
import type { CohortMemberRow, FeedbackRow } from "@/lib/db/types";
import { FeedbackForm } from "./FeedbackForm";
import { setFeedbackStatus } from "./actions";

export const metadata = { title: "Feedback" };

export default async function FeedbackPage() {
  const member = await requirePageEnabled("/feedback");
  const isAdmin = member.role === "admin";
  const supabase = await createClient();

  // RLS scopes this: members see their own, admins see everyone's.
  const { data } = await supabase
    .from("feedback")
    .select("id, member_id, body, screenshot_path, status, created_at")
    .order("created_at", { ascending: false });
  const items = (data ?? []) as FeedbackRow[];

  // Signed URLs for screenshots (private bucket) + author names for admins.
  const admin = createAdminClient();
  const signedUrls = new Map<string, string>();
  await Promise.all(
    items
      .filter((i) => i.screenshot_path)
      .map(async (i) => {
        const { data: signed } = await admin.storage
          .from("feedback")
          .createSignedUrl(i.screenshot_path as string, 3600);
        if (signed?.signedUrl) signedUrls.set(i.id, signed.signedUrl);
      }),
  );

  let names = new Map<string, string>();
  if (isAdmin) {
    const { data: nameRows } = await supabase.from("cohort_members").select("id, name, whatsapp");
    names = nameMap((nameRows ?? []) as CohortMemberRow[]);
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Feedback</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Spotted a bug or have an idea? Let the admins know — attach a screenshot
          if it helps.
        </p>
      </div>

      <FeedbackForm />

      <section className="flex flex-col gap-3">
        <h2 className="font-display font-semibold text-[#0E151B]">
          {isAdmin ? `All feedback (${items.length})` : "Your feedback"}
        </h2>
        {items.length === 0 ? (
          <p className="text-sm text-[#9AA2A6]">Nothing yet.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((i) => (
              <li key={i.id} className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
                <div className="flex items-center justify-between text-xs text-[#9AA2A6]">
                  <span>
                    {isAdmin ? names.get(i.member_id) ?? "Member" : "You"} ·{" "}
                    {new Date(i.created_at).toLocaleString()}
                  </span>
                  <span
                    className={
                      i.status === "resolved"
                        ? "rounded-full bg-[#E7EDF1] px-2 py-0.5 font-medium text-[#023069]"
                        : "rounded-full bg-[#FBF6EE] px-2 py-0.5 font-medium text-[#B0792E]"
                    }
                  >
                    {i.status}
                  </span>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-[#1E262C]">{i.body}</p>
                {signedUrls.has(i.id) ? (
                  <a
                    href={signedUrls.get(i.id)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-block text-xs font-semibold text-[#023069] hover:text-[#02214A]"
                  >
                    📎 View screenshot
                  </a>
                ) : null}
                {isAdmin ? (
                  <form action={setFeedbackStatus} className="mt-2">
                    <input type="hidden" name="id" value={i.id} />
                    <input
                      type="hidden"
                      name="status"
                      value={i.status === "resolved" ? "open" : "resolved"}
                    />
                    <button className="text-xs font-semibold text-[#023069] hover:text-[#02214A]">
                      {i.status === "resolved" ? "Reopen" : "Mark resolved"}
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
