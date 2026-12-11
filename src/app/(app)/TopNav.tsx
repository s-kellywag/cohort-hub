"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { isPageListed, type PageFlags } from "@/lib/pages";
import { NavMenu } from "./NavMenu";
import { SITE } from "@/config/site";

// A deliberately focused top bar — the full navigation lives in the menu (☰).
const PRIMARY = [
  { href: "/calendar", label: "Calendar" },
  { href: "/topics", label: "Topics" },
  { href: "/profile", label: "Profile" },
];

export function TopNav({
  isAdmin,
  unread,
  email,
  whatsappUrl,
  flags,
  badge,
}: {
  isAdmin: boolean;
  unread: number;
  email: string;
  whatsappUrl?: string;
  flags: PageFlags;
  /** The member's cohort badge (falls back to SITE.cohortBadge). */
  badge: string;
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  // Top bar stays focused on Calendar / Topics / Profile; hide any a member
  // can't see. Admin and everything else live in the menu (☰).
  const links = PRIMARY.filter((l) => isPageListed(l.href, isAdmin, flags));

  return (
    <header className="border-b border-[#EAEDEE] bg-white">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-6 py-3">
        <Link href="/dashboard" className="flex flex-none items-center gap-3">
          <Image
            src={SITE.logoPath}
            alt=""
            width={34}
            height={34}
            className="rounded-full"
          />
          <span className="font-display text-[18px] font-semibold text-[#0E151B]">
            {SITE.appName}
          </span>
          <span className="hidden rounded-[5px] bg-[#E7EDF1] px-2 py-1 text-[10px] font-bold tracking-[0.14em] text-[#023069] sm:inline">
            {badge}
          </span>
        </Link>

        <nav className="flex items-center gap-1 text-sm font-medium text-[#566]">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`hidden rounded-lg px-3 py-1.5 sm:inline-block ${
                isActive(l.href)
                  ? "bg-[#E7EDF1] font-semibold text-[#023069]"
                  : "text-[#566] hover:text-[#023069]"
              }`}
            >
              {l.label}
            </Link>
          ))}

          <Link
            href="/notifications"
            title="Notifications"
            className="relative ml-1 inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F1F3F4] text-[#3A4147] hover:bg-[#E7EDF1]"
          >
            🔔
            {unread > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-[#C0392B] px-1 text-[10px] font-bold text-white">
                {unread > 9 ? "9+" : unread}
              </span>
            ) : null}
          </Link>

          <span className="mx-1 hidden h-5 w-px bg-[#E2E6E8] sm:inline-block" />
          <NavMenu isAdmin={isAdmin} email={email} whatsappUrl={whatsappUrl} flags={flags} />
        </nav>
      </div>
    </header>
  );
}
