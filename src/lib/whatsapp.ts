// Shared WhatsApp helpers — used by server actions (validation) and by client/
// server components (rendering the action button). Pure, no server-only imports.

/** True if `raw` contains a plausible phone number (7–15 digits, E.164-ish). */
export function isValidWhatsapp(raw: string): boolean {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

/**
 * Build a safe `https://wa.me/<digits>` link from a stored number, or null if it
 * has no usable digits. Strips everything but digits, so a stored value can never
 * inject anything into the URL.
 */
export function whatsappLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return null;
  return `https://wa.me/${digits}`;
}
