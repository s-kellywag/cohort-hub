import Link from "next/link";
import { requireMember } from "@/lib/auth";
import { getMyNotifications } from "@/lib/topics";
import { markAllRead } from "./actions";

export const metadata = { title: "Notifications" };

export default async function NotificationsPage() {
  await requireMember();
  const notifications = await getMyNotifications();
  const hasUnread = notifications.some((n) => !n.read_at);

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-[28px] font-semibold text-[#0E151B] sm:text-[32px]">Notifications</h1>
        {hasUnread ? (
          <form action={markAllRead}>
            <button className="rounded-[10px] border border-[#D6DBDE] bg-white px-4 py-2 text-sm font-semibold text-[#023069] hover:bg-[#E7EDF1]">
              Mark all read
            </button>
          </form>
        ) : null}
      </div>

      {notifications.length === 0 ? (
        <p className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#9AA2A6]">
          Nothing yet. You&apos;ll be notified when a new topic is raised, an
          announcement is posted, or a topic you voted on changes.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {notifications.map((n) => {
            const body = (
              <div
                className={`rounded-2xl border p-4 ${
                  n.read_at
                    ? "border-[#E5E9EB] bg-white"
                    : "border-[#CFDFE6] bg-[#E7EDF1]"
                }`}
              >
                <p className="text-sm text-[#1E262C]">{n.body}</p>
                <p className="mt-1 text-xs text-[#9AA2A6]">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
            );
            return (
              <li key={n.id}>
                {n.link ? <Link href={n.link}>{body}</Link> : body}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
