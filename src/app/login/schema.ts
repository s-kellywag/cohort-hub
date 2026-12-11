import { z } from "zod";
import { ALLOWED_EMAIL_DOMAINS, domainsLabel, isAllowedDomainEmail } from "../../lib/email-domain.ts";

/**
 * Step-1 login input. Addresses outside the allowed domain are refused here,
 * before the auth provider is ever called. `domain` is injectable for tests;
 * by default it is the main domain plus staging's optional test domain.
 */
export function emailSchemaFor(domain: string | readonly string[] = ALLOWED_EMAIL_DOMAINS) {
  const label = domainsLabel(typeof domain === "string" ? [domain] : domain);
  return z.object({
    email: z
      .email({ error: "Enter a valid email address." })
      .trim()
      .toLowerCase()
      .refine((e) => isAllowedDomainEmail(e, domain), {
        error: `Use your ${label} email address.`,
      }),
  });
}
