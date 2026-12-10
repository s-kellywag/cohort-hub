/** Anchors for the admin section nav — id must match each CollapsibleSection id. */
export const ADMIN_SECTIONS: { id: string; label: string }[] = [
  { id: "login-diagnostics", label: "Login" },
  { id: "pages", label: "Pages" },
  { id: "add-members", label: "Add members" },
  { id: "allowlist", label: "Allowlist" },
  { id: "members", label: "Members" },
  { id: "subjects", label: "Subjects" },
  { id: "groups", label: "Working groups" },
  { id: "switches", label: "Class switches" },
  { id: "member-sections", label: "Member sections" },
  { id: "class-time", label: "Class time polls" },
  { id: "surveys", label: "Surveys" },
  { id: "lms", label: "Links & LMS" },
  { id: "residentials", label: "Trips" },
  { id: "key-dates", label: "Key dates" },
];

/**
 * Sticky in-page section index for the admin console. Anchor links scroll to
 * each section; browsers auto-expand a targeted <details>, so a collapsed
 * section opens when you jump to it. No client JS.
 */
export function AdminSectionNav() {
  return (
    <nav className="sticky top-0 z-20 -mx-6 mb-2 border-b border-[#E5E9EB] bg-[#F7F8FA]/95 px-6 py-2 backdrop-blur">
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {ADMIN_SECTIONS.map((s) => (
          <a key={s.id} href={`#${s.id}`} className="text-[#5A656B] hover:text-[#023069]">
            {s.label}
          </a>
        ))}
      </div>
    </nav>
  );
}
