/**
 * Branding and cohort settings. Change these to run your own copy.
 *
 * Read by the top bar, the root layout metadata, the login page, the about
 * page, outgoing emails and calendar feeds. Plain TypeScript with no imports so
 * server code, client components and Node scripts can all use it.
 */
export const SITE = {
  /** Product name shown in the top bar, page titles and emails. */
  appName: "Cohort Hub",
  /** Your group's name, shown on the dashboard and login page. */
  cohortName: "Demo Cohort 2027",
  /** Short badge text next to the logo (keep it to ~10 characters). */
  cohortBadge: "DEMO 27",
  /** One-line description for the login page and <meta name="description">. */
  tagline: "A private space for one class to plan trips, events, votes and surveys.",
  /** Primary brand color. The CSS theme in globals.css uses the same value. */
  accentColor: "#023069",
  /** Secondary highlight color (badges, call-to-action buttons). */
  highlightColor: "#E8B475",
  /** Logo served from /public. A neutral generated mark ships with the repo. */
  logoPath: "/logo.svg",
  /**
   * Time zone that class-switch deadlines are measured in. Use the zone your
   * classes are scheduled in.
   */
  timeZone: "Europe/London",
  /**
   * Labels members read for the two live class timeslots. The codes are fixed
   * (F1 = earlier, F2 = later; the database checks them).
   */
  sections: { F1: "Session 1 (earlier)", F2: "Session 2 (later)" },
} as const;

export type SiteConfig = typeof SITE;
