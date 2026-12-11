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
// An admin can also archive a page: it leaves every menu (admins' too), is
// closed to members, and Restore brings it back with its show/hide setting.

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

/** The member visibility flag of a toggleable page (visible when unset). */
export function flagState(href: string, flags: PageFlags): boolean {
  return flags[href] ?? true;
}

/**
 * Archiving is stored as an extra feature_flags row, keyed "archived:<href>",
 * so an admin can archive or restore a page without a schema change.
 */
export const ARCHIVE_PREFIX = "archived:";
export function archiveKey(href: string): string {
  return `${ARCHIVE_PREFIX}${href}`;
}

/** Archived by an admin (restorable). Core pages can't be archived. */
export function isArchived(href: string, flags: PageFlags): boolean {
  const page = APP_PAGES.find((p) => p.href === href);
  if (!page || !page.toggleable) return false;
  return flags[archiveKey(href)] === true;
}

/** Whether a page belongs in this viewer's menu: visible and not archived. */
export function isPageListed(href: string, isAdmin: boolean, flags: PageFlags): boolean {
  return !isArchived(href, flags) && isPageVisible(href, isAdmin, flags);
}

export type PageStatus = "visible" | "admins" | "archived";
export type PageFilter = "active" | PageStatus;
export type PageSort = "menu" | "az" | "status";

export interface AdminPageRow {
  href: string;
  label: string;
  icon?: string;
  status: PageStatus;
}

/** Every toggleable page with its admin-panel status, in menu order. */
export function adminPageRows(flags: PageFlags): AdminPageRow[] {
  return toggleablePages().map((p) => ({
    href: p.href,
    label: p.label,
    icon: p.icon,
    status: isArchived(p.href, flags) ? "archived" : flagState(p.href, flags) ? "visible" : "admins",
  }));
}

const STATUS_ORDER: Record<PageStatus, number> = { visible: 0, admins: 1, archived: 2 };

/** Filter by status and name/path text, then sort, for the admin panel. */
export function selectAdminPages(
  rows: AdminPageRow[],
  opts: { query: string; filter: PageFilter; sort: PageSort },
): AdminPageRow[] {
  const q = opts.query.trim().toLowerCase();
  const out = rows.filter((r) => {
    if (opts.filter === "active" ? r.status === "archived" : r.status !== opts.filter) return false;
    return !q || r.label.toLowerCase().includes(q) || r.href.toLowerCase().includes(q);
  });
  if (opts.sort === "az") out.sort((a, b) => a.label.localeCompare(b.label));
  if (opts.sort === "status") out.sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  return out;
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
  if (isArchived(href, flags)) return false;
  return flagState(href, flags);
}
