import { adminPageRows, type PageFlags } from "@/lib/pages";
import { CollapsibleSection } from "./CollapsibleSection";
import { PageFlagsList } from "./PageFlagsList";

/**
 * Admin control for page visibility. Each toggleable page can be shown or hidden
 * for members, or archived (out of every menu, closed to members, restorable);
 * admins always see every page regardless. Add a new page to APP_PAGES
 * (src/lib/pages.ts) and it appears here automatically.
 */
export function PageFlags({ flags }: { flags: PageFlags }) {
  return (
    <CollapsibleSection title="Pages &amp; visibility" id="pages">
      <p className="mb-3 text-xs text-[#9AA2A6]">
        Show or hide pages for members. You (and other admins) always see every page,
        so you can build and preview a page before switching it on for everyone.
        Archive takes a page out of every menu, yours included; saved answers are kept
        and Restore brings it back as it was.
      </p>
      <PageFlagsList rows={adminPageRows(flags)} />
    </CollapsibleSection>
  );
}
