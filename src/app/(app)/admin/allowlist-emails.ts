// Pure allowlist input helpers — kept out of actions.ts because every export in
// a "use server" file must be an async Server Action, which makes these
// untestable there. Imported back by actions.ts; behavior is unchanged.

import { ALLOWED_EMAIL_DOMAIN, escapeDomain } from "../../../lib/email-domain.ts";

/**
 * Parse a textarea/CSV blob of emails into a clean list validated against the
 * allowed domain (production: ALLOWED_EMAIL_DOMAIN; tests inject their own).
 */
export function parseEmails(
  raw: string,
  domain: string = ALLOWED_EMAIL_DOMAIN,
): { valid: string[]; invalid: string[] } {
  const re = new RegExp(`^[^@\\s]+@${escapeDomain(domain)}$`);
  const tokens = raw
    .split(/[\s,;]+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);
  const valid: string[] = [];
  const invalid: string[] = [];
  for (const t of new Set(tokens)) {
    if (re.test(t)) valid.push(t);
    else invalid.push(t);
  }
  return { valid, invalid };
}

/**
 * Only allow http(s) URLs through (or empty). A stored `javascript:`/`data:`
 * value would otherwise execute when rendered as a link href.
 */
export const safeHttp = (v: string): string =>
  v === "" || /^https?:\/\//i.test(v) ? v : "";
