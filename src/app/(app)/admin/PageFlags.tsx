import { toggleablePages, type PageFlags } from "@/lib/pages";
import { CollapsibleSection } from "./CollapsibleSection";
import { setPageFlag } from "./flag-actions";

/**
 * Admin control for page visibility. Each toggleable page can be shown or hidden
 * for members; admins always see every page regardless. Add a new page to
 * APP_PAGES (src/lib/pages.ts) and it appears here automatically.
 */
export function PageFlags({ flags }: { flags: PageFlags }) {
  const pages = toggleablePages();
  return (
    <CollapsibleSection title="Pages &amp; visibility" id="pages">
      <p className="mb-3 text-xs text-[#9AA2A6]">
        Show or hide pages for members. You (and other admins) always see every page,
        so you can build and preview a page before switching it on for everyone.
      </p>
      <ul className="divide-y divide-[#EEF1F2]">
        {pages.map((p) => {
          const enabled = flags[p.href] ?? true;
          return (
            <li key={p.href} className="flex items-center justify-between py-2 text-sm">
              <span className="text-[#1E262C]">
                {p.label}
                <span className="ml-2 text-xs text-[#9AA2A6]">{p.href}</span>
              </span>
              <div className="flex items-center gap-3">
                {enabled ? (
                  <span className="text-xs text-[#023069]">🟢 visible to members</span>
                ) : (
                  <span className="text-xs text-[#9AA2A6]">⚪ admins only</span>
                )}
                <form action={setPageFlag}>
                  <input type="hidden" name="key" value={p.href} />
                  <input type="hidden" name="enabled" value={enabled ? "false" : "true"} />
                  <button
                    type="submit"
                    className="rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
                  >
                    {enabled ? "Hide" : "Show"}
                  </button>
                </form>
              </div>
            </li>
          );
        })}
      </ul>
    </CollapsibleSection>
  );
}
