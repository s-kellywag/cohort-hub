// Pure helper extracted from createResidentialEvent (a "use server" file).

/**
 * Normalize a raw headcount-cap form value into a positive integer cap, or null
 * when there's no usable cap. Blank/undefined → null; zero, negatives, and
 * non-numeric → null; "12" / "12 people" → 12.
 */
export function parseHeadcountCap(raw: string | undefined | null): number | null {
  if (!raw) return null;
  const cap = Number.parseInt(raw, 10);
  return cap && cap > 0 ? cap : null;
}
