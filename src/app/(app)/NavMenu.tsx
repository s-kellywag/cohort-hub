"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { signOut } from "@/app/actions";
import { isPageListed, menuPages, type PageFlags } from "@/lib/pages";

/** Hamburger menu holding the full navigation + sign out. */
export function NavMenu({
  isAdmin,
  email,
  whatsappUrl,
  flags,
}: {
  isAdmin: boolean;
  email: string;
  whatsappUrl?: string;
  flags: PageFlags;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // Derived from APP_PAGES (single source of truth) so a newly-onboarded page
  // shows up automatically once its entry is added. Flag/role gating via
  // isPageListed (archived pages drop out for admins too); the label carries its icon.
  const visible = (href: string) => isPageListed(href, isAdmin, flags);
  const primary = menuPages("primary").filter((l) => visible(l.href));
  const secondary = menuPages("secondary").filter((l) => visible(l.href));
  const linkClass = "block px-4 py-2 text-sm text-slate-700 hover:bg-slate-50";

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        aria-label="Menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-300 text-slate-700 hover:bg-slate-50"
      >
        ☰
      </button>
      {open ? (
        <div className="absolute right-0 z-20 mt-2 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
          <p className="truncate px-4 py-2 text-xs text-slate-400">{email}</p>
          {primary.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className={linkClass}>
              {l.icon ? `${l.icon} ` : ""}
              {l.label}
            </Link>
          ))}
          {isAdmin ? (
            <Link href="/admin" onClick={() => setOpen(false)} className={linkClass}>
              🛠️ Admin
            </Link>
          ) : null}
          <Link href="/notifications" onClick={() => setOpen(false)} className={linkClass}>
            🔔 Notifications
          </Link>
          <div className="my-1 border-t border-slate-100" />
          {secondary.map((l) => (
            <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className={linkClass}>
              {l.icon ? `${l.icon} ` : ""}
              {l.label}
            </Link>
          ))}
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setOpen(false)}
              className={linkClass}
            >
              💬 Group WhatsApp ↗
            </a>
          ) : null}
          <div className="my-1 border-t border-slate-100" />
          <form action={signOut}>
            <button
              type="submit"
              className="block w-full px-4 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
            >
              ↩︎ Sign out
            </button>
          </form>
        </div>
      ) : null}
    </div>
  );
}
