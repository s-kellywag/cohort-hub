// Pure formatting for an Outlook-style recipient list, e.g.
//   "ONE Student" <student.one@cohort.example>
// Used to build a copy-pasteable list of people to email.

/** Title-case a single token (handling hyphens: "jean-luc" → "Jean-Luc"). */
function titleCase(s: string): string {
  return s
    .split("-")
    .map((p) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : p))
    .join("-");
}

/** "SURNAME Given" from a display name, falling back to the email local-part. */
export function outlookDisplayName(name: string | null, email: string): string {
  const trimmed = (name ?? "").trim();
  if (trimmed) {
    const parts = trimmed.split(/\s+/);
    const surname = parts[parts.length - 1].toUpperCase();
    const given = parts.slice(0, -1).join(" ");
    return given ? `${surname} ${given}` : surname;
  }
  // No display name: derive from firstname.lastname@domain.
  const local = email.split("@")[0] ?? "";
  const dot = local.split(".");
  if (dot.length >= 2 && dot[0] && dot[1]) {
    return `${dot[1].toUpperCase()} ${titleCase(dot[0])}`;
  }
  return local || email;
}

/** A single Outlook recipient entry: "SURNAME Given" <email>. */
export function outlookEntry(name: string | null, email: string): string {
  return `"${outlookDisplayName(name, email)}" <${email}>`;
}

/** A semicolon-separated recipient list (Outlook's "To:" delimiter). */
export function outlookList(people: { name: string | null; email: string }[]): string {
  return people.map((p) => outlookEntry(p.name, p.email)).join("; ");
}
