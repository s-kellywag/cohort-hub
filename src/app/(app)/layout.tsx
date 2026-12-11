import { requireMember } from "@/lib/auth";
import { getUnreadCount } from "@/lib/topics";
import { getWhatsappUrl } from "@/lib/config";
import { getPageFlags } from "@/lib/flags";
import { getCohort } from "@/lib/cohorts-server";
import { SITE } from "@/config/site";
import { TopNav } from "./TopNav";

/**
 * Shell for all authenticated pages. `requireMember()` is the server-side gate:
 * non-members never render anything here (they're redirected to /login).
 */
export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const member = await requireMember();
  const isAdmin = member.role === "admin";
  const [unread, whatsappUrl, flags, cohort] = await Promise.all([
    getUnreadCount(),
    getWhatsappUrl(),
    getPageFlags(),
    getCohort(member.cohort_id),
  ]);

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <TopNav
        isAdmin={isAdmin}
        unread={unread}
        email={member.email}
        whatsappUrl={whatsappUrl}
        flags={flags}
        badge={cohort?.badge ?? SITE.cohortBadge}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-8">{children}</main>
    </div>
  );
}
