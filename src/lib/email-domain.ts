/**
 * The one place the sign-in email domain is configured.
 *
 * Only addresses at ALLOWED_EMAIL_DOMAIN can sign in. It is read from the
 * `ALLOWED_EMAIL_DOMAIN` environment variable and defaults to the reserved
 * domain `cohort.example` (RFC 2606/6761), so a fresh clone never points at a
 * real organization. `next.config.ts` inlines the same value into the browser
 * bundle, so server and client always agree.
 *
 * Every check (login form, admin allowlist parser, Expertise Exchange
 * validator, seed script) reads this constant, and each takes an optional
 * `domain` argument so tests can inject their own domain.
 *
 * Plain TypeScript with no imports, so Node scripts in scripts/ can import it
 * directly (Node 24 strips the types).
 */

export const DEFAULT_EMAIL_DOMAIN = "cohort.example";

/** A bare DNS name: labels of letters, digits and hyphens, at least one dot, no "@". */
const BARE_DOMAIN = /^(?=.{3,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))+$/;

/**
 * Validate and normalize a configured domain. Throws on anything that is not a
 * bare domain (e.g. "@school.example", "https://school.example", "school").
 */
export function parseAllowedDomain(raw: string | undefined | null): string {
  const value = (raw ?? "").trim().toLowerCase();
  if (value === "") return DEFAULT_EMAIL_DOMAIN;
  if (!BARE_DOMAIN.test(value)) {
    throw new Error(
      `ALLOWED_EMAIL_DOMAIN must be a bare domain such as "cohort.example" (no "@", scheme or path); got "${raw}".`,
    );
  }
  return value;
}

/** Validated at module load, so a bad value fails the build and the server start. */
export const ALLOWED_EMAIL_DOMAIN = parseAllowedDomain(
  typeof process !== "undefined" ? process.env.ALLOWED_EMAIL_DOMAIN : undefined,
);

/**
 * A staging deployment may ADD one test sign-in domain through the
 * STAGING_SIGNIN_EMAIL_DOMAIN env var, so test accounts can live at a domain you
 * control while the main domain keeps working. It is server-only (not inlined
 * into the browser), ignored on a Vercel production deployment
 * (VERCEL_ENV=production) whatever it says, and ignored if malformed or equal
 * to the main domain. The admin allowlist still decides who signs in.
 */
export function resolveTestEmailDomain(
  env: Record<string, string | undefined>,
  mainDomain: string = ALLOWED_EMAIL_DOMAIN,
): string | null {
  if (env.VERCEL_ENV === "production") return null;
  const v = env.STAGING_SIGNIN_EMAIL_DOMAIN?.trim().toLowerCase();
  if (!v || v === mainDomain) return null;
  return BARE_DOMAIN.test(v) ? v : null;
}

export const TEST_EMAIL_DOMAIN = resolveTestEmailDomain(
  typeof process === "undefined" ? {} : process.env,
);

/** Every domain sign-in accepts here: the main domain, plus staging's test one. */
export const ALLOWED_EMAIL_DOMAINS: readonly string[] = TEST_EMAIL_DOMAIN
  ? [ALLOWED_EMAIL_DOMAIN, TEST_EMAIL_DOMAIN]
  : [ALLOWED_EMAIL_DOMAIN];

/** "@a" or "@a or @b", for messages. */
export function domainsLabel(domains: readonly string[] = ALLOWED_EMAIL_DOMAINS): string {
  return domains.map((d) => `@${d}`).join(" or ");
}

/** Escape a domain for use inside a RegExp. */
export function escapeDomain(domain: string): string {
  return domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * True when `email` (already trimmed and lowercased) ends with "@<domain>" for
 * one of the given domains. This is the sign-in gate used by the login action.
 */
export function isAllowedDomainEmail(
  email: string,
  domain: string | readonly string[] = ALLOWED_EMAIL_DOMAINS,
): boolean {
  const list = typeof domain === "string" ? [domain] : domain;
  return list.some((d) => email.endsWith(`@${d}`));
}
