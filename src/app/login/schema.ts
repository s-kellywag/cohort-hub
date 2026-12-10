import { z } from "zod";
import { ALLOWED_EMAIL_DOMAIN, isAllowedDomainEmail } from "../../lib/email-domain.ts";

/**
 * Step-1 login input. Addresses outside the allowed domain are refused here,
 * before the auth provider is ever called. `domain` is injectable for tests.
 */
export function emailSchemaFor(domain: string = ALLOWED_EMAIL_DOMAIN) {
  return z.object({
    email: z
      .email({ error: "Enter a valid email address." })
      .trim()
      .toLowerCase()
      .refine((e) => isAllowedDomainEmail(e, domain), {
        error: `Use your @${domain} email address.`,
      }),
  });
}
