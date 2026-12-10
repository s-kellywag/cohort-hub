import { requirePageEnabled } from "@/lib/flags";
import { createClient } from "@/lib/db/server";
import { createAdminClient } from "@/lib/db/admin";
import type { ResourceRow } from "@/lib/db/types";
import { groupResourcesByKind } from "@/lib/resources";
import { AddLinkForm } from "./AddLinkForm";
import { deleteResource } from "./actions";

export const metadata = { title: "Resources" };

export default async function ResourcesPage() {
  const member = await requirePageEnabled("/resources");
  const isAdmin = member.role === "admin";
  const supabase = await createClient();

  const { data } = await supabase
    .from("resources")
    .select("id, course, title, kind, file_path, url, uploaded_by, created_at")
    .order("course", { ascending: true })
    .order("created_at", { ascending: false });
  const resources = (data ?? []) as ResourceRow[];

  // Signed download URLs for uploaded files (private bucket); links use their url.
  const admin = createAdminClient();
  const urls = new Map<string, string>();
  await Promise.all(
    resources.map(async (r) => {
      if (!r.file_path) return;
      const { data: signed } = await admin.storage
        .from("resources")
        .createSignedUrl(r.file_path, 3600);
      if (signed?.signedUrl) urls.set(r.id, signed.signedUrl);
    }),
  );

  // Group by subject.
  const byCourse = new Map<string, ResourceRow[]>();
  for (const r of resources) {
    const arr = byCourse.get(r.course) ?? [];
    arr.push(r);
    byCourse.set(r.course, arr);
  }
  const courses = [...byCourse.keys()].sort();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div>
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Resources</h1>
        <p className="mt-1 text-sm text-[#5A656B]">
          Useful links shared by the class, organized by topic.
        </p>
      </div>

      <AddLinkForm />

      {resources.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          Nothing here yet. Share the first link above.
        </p>
      ) : (
        courses.map((course) => {
          const items = byCourse.get(course)!;
          // Sub-group by kind inside the subject: canonical order, empty kinds
          // dropped, newest-first preserved from the query within each group.
          const groups = groupResourcesByKind(items);
          // A lone group has nothing to distinguish itself from, so the heading is
          // pure noise — a single-kind subject (including the all-"Other" state
          // before anything is re-filed) renders as the plain flat list.
          const showKindHeadings = groups.length > 1;
          return (
          <details key={course} open className="rounded-2xl border border-[#E5E9EB] bg-white p-6">
            <summary className="mb-3 cursor-pointer font-display font-semibold text-[#0E151B]">
              {course}{" "}
              <span className="text-sm font-normal text-[#9AA2A6]">
                · {items.length} {items.length === 1 ? "item" : "items"}
              </span>
            </summary>
            {groups.map((group) => (
              <section key={group.kind} className="mt-3 first:mt-0">
                {showKindHeadings ? (
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-[#5A656B]">
                    {group.icon} {group.label}
                  </h3>
                ) : null}
                <ul className="divide-y divide-[#EEF1F2]">
                  {group.items.map((r) => {
                    const href = r.url ?? urls.get(r.id);
                    const icon = r.url ? "🔗" : "📎";
                    return (
                    <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        {href ? (
                          <a
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="truncate text-sm font-semibold text-[#023069] hover:text-[#02214A]"
                          >
                            {icon} {r.title}
                          </a>
                        ) : (
                          <span className="text-sm text-[#1E262C]">{icon} {r.title}</span>
                        )}
                        <p className="text-xs text-[#9AA2A6]">
                          {new Date(r.created_at).toLocaleDateString()}
                        </p>
                      </div>
                      {r.uploaded_by === member.id || isAdmin ? (
                        <form action={deleteResource}>
                          <input type="hidden" name="id" value={r.id} />
                          <button className="shrink-0 text-xs text-[#C0392B] hover:text-[#a32f22]">
                            Delete
                          </button>
                        </form>
                      ) : null}
                    </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </details>
          );
        })
      )}
    </div>
  );
}
