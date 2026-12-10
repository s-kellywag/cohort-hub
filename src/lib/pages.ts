// Registry of member-facing pages + the pure visibility rule. No server-only
// imports, so both server code and the nav client components can use it.
//
// This is the SINGLE SOURCE OF TRUTH for navigation: the hamburger menu
// (NavMenu) and the admin visibility panel (PageFlags) both derive from it.
// Onboarding a new feature = add one entry here (with an icon + menuGroup) and
// it appears in the menu and the admin toggle list automatically.
//
// Visibility model: admins always see every page. Members see a page when it's
// either non-toggleable (core) or its feature flag is enabled. A missing flag
// defaults to visible, so nothing disappears before an admin touches it.

export interface AppPage {
  href: string;
  label: string;
  /** Core pages (Dashboard/Profile/Notifications) are always visible. */
  toggleable: boolean;
  /** Emoji shown next to the label in the nav menu. */
  icon?: string;
  /**
   * Which nav-menu group this page sits in. "primary" = top of the menu,
   * "secondary" = below the divider. Omit for pages rendered specially
   * (Dashboard, Notifications) that the menu positions itself.
   */
  menuGroup?: "primary" | "secondary";
}

export const APP_PAGES: AppPage[] = [
  { href: "/dashboard", label: "Dashboard", toggleable: false, icon: "🏠", menuGroup: "primary" },
  { href: "/calendar", label: "Calendar", toggleable: true, icon: "📅", menuGroup: "primary" },
  { href: "/events", label: "Events", toggleable: true, icon: "🎟️", menuGroup: "primary" },
  { href: "/residentials", label: "Trips", toggleable: true, icon: "🏨", menuGroup: "primary" },
  { href: "/topics", label: "Topics", toggleable: true, icon: "🧩", menuGroup: "primary" },
  { href: "/scheduling", label: "Meeting scheduling", toggleable: true, icon: "🕒", menuGroup: "primary" },
  { href: "/expertise-exchange", label: "Expertise Exchange", toggleable: true, icon: "🎓", menuGroup: "primary" },
  { href: "/switches", label: "Class switches", toggleable: true, icon: "🔁", menuGroup: "primary" },
  { href: "/class-time", label: "Class time check", toggleable: true, icon: "🗳️", menuGroup: "primary" },
  { href: "/surveys", label: "Surveys", toggleable: true, icon: "📝", menuGroup: "primary" },
  { href: "/resources", label: "Resources", toggleable: true, icon: "📎", menuGroup: "secondary" },
  { href: "/announcements", label: "News", toggleable: true, icon: "📣", menuGroup: "secondary" },
  { href: "/feedback", label: "Feedback", toggleable: true, icon: "💬", menuGroup: "secondary" },
  { href: "/about", label: "About", toggleable: true, icon: "ℹ️", menuGroup: "secondary" },
  { href: "/contribute", label: "Contribute", toggleable: true, icon: "🚀", menuGroup: "secondary" },
  { href: "/profile", label: "Profile", toggleable: false, icon: "👤", menuGroup: "secondary" },
  { href: "/notifications", label: "Notifications", toggleable: false },
];

/** Pages an admin can switch on/off for members. */
export function toggleablePages(): AppPage[] {
  return APP_PAGES.filter((p) => p.toggleable);
}

/**
 * Pages for a nav-menu group, in registry order. A toggleable page that forgot
 * to set `menuGroup` falls back into "secondary" so a newly-onboarded feature
 * can never silently lack a menu entry.
 */
export function menuPages(group: "primary" | "secondary"): AppPage[] {
  return APP_PAGES.filter((p) => {
    if (p.href === "/notifications") return false; // rendered specially (badge)
    if (p.menuGroup) return p.menuGroup === group;
    return group === "secondary" && p.toggleable;
  });
}

export type PageFlags = Record<string, boolean>;

/**
 * Whether `href` should be visible to this viewer.
 * - admins: everything
 * - core (non-toggleable) pages: always
 * - toggleable pages: the flag value, defaulting to visible when unset
 * - unknown hrefs: visible (don't hide things we don't manage)
 */
export function isPageVisible(href: string, isAdmin: boolean, flags: PageFlags): boolean {
  if (isAdmin) return true;
  const page = APP_PAGES.find((p) => p.href === href);
  if (!page || !page.toggleable) return true;
  return flags[href] ?? true;
}
