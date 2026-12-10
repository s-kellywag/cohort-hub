"use client";

import { useId, useState } from "react";
import { BoxCard, type BoxVM } from "./BoxCard";

type Tab = "mine" | "browse";

/**
 * The page's two-tab organization (POR §8). "My topics" is everything you follow
 * or are an expert in, ordered by what happens soonest; "Browse" is the rest.
 * The split itself is done server-side by `splitTopics` — this component only
 * owns which tab is showing.
 */
export function TopicTabs({
  myTopics,
  browseExpertise,
  browseSquads,
  archivedTopics,
  viewerZone,
  isAdmin,
}: {
  myTopics: BoxVM[];
  /** Free-text expertise topics you're not in, alphabetically. */
  browseExpertise: BoxVM[];
  /** Study squads you're not in, grouped by subject (subject order). */
  browseSquads: BoxVM[];
  /** Soft-deleted topics — out of both lists, restorable from the shelf. */
  archivedTopics: BoxVM[];
  viewerZone: string;
  isAdmin: boolean;
}) {
  // Land on whichever tab has something to show — a cohort member with no
  // topics yet should see the catalog, not an empty shelf.
  const [tab, setTab] = useState<Tab>(myTopics.length ? "mine" : "browse");
  const baseId = useId();
  const browseCount = browseExpertise.length + browseSquads.length;

  const panelId = (t: Tab) => `${baseId}-${t}-panel`;
  const tabId = (t: Tab) => `${baseId}-${t}-tab`;

  return (
    <div className="flex flex-col gap-5">
      <div role="tablist" aria-label="Topic view" className="flex flex-wrap gap-2">
        <TabButton
          id={tabId("mine")}
          controls={panelId("mine")}
          active={tab === "mine"}
          count={myTopics.length}
          onSelect={() => setTab("mine")}
        >
          My topics
        </TabButton>
        <TabButton
          id={tabId("browse")}
          controls={panelId("browse")}
          active={tab === "browse"}
          count={browseCount}
          onSelect={() => setTab("browse")}
        >
          Browse
        </TabButton>
      </div>

      {tab === "mine" ? (
        <section id={panelId("mine")} role="tabpanel" aria-labelledby={tabId("mine")}>
          {myTopics.length ? (
            <Masonry boxes={myTopics} viewerZone={viewerZone} isAdmin={isAdmin} />
          ) : (
            <EmptyShelf>
              You&rsquo;re not in any topics yet. Open <strong>Browse</strong> and follow one
              — you&rsquo;ll hear when it schedules a session.
            </EmptyShelf>
          )}
        </section>
      ) : (
        <section
          id={panelId("browse")}
          role="tabpanel"
          aria-labelledby={tabId("browse")}
          className="flex flex-col gap-6"
        >
          {browseCount ? (
            <>
              {browseExpertise.length ? (
                <div>
                  <h2 className="mb-3 font-display text-lg font-semibold text-[#0E151B]">
                    💡 Expertise
                  </h2>
                  <Masonry boxes={browseExpertise} viewerZone={viewerZone} isAdmin={isAdmin} />
                </div>
              ) : null}
              {browseSquads.length ? (
                <div>
                  <h2 className="mb-3 font-display text-lg font-semibold text-[#0E151B]">
                    📚 Study squads
                  </h2>
                  <Masonry boxes={browseSquads} viewerZone={viewerZone} isAdmin={isAdmin} />
                </div>
              ) : null}
            </>
          ) : (
            <EmptyShelf>
              {myTopics.length
                ? "Nothing left to browse — you're in every topic there is."
                : "No topics yet. Suggest an expertise or start a study squad above."}
            </EmptyShelf>
          )}

          {archivedTopics.length ? (
            <ArchivedShelf topics={archivedTopics} viewerZone={viewerZone} isAdmin={isAdmin} />
          ) : null}
        </section>
      )}
    </div>
  );
}

function TabButton({
  id,
  controls,
  active,
  count,
  onSelect,
  children,
}: {
  id: string;
  controls: string;
  active: boolean;
  count: number;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      id={id}
      role="tab"
      aria-selected={active}
      aria-controls={controls}
      onClick={onSelect}
      className={
        active
          ? "rounded-full bg-[#023069] px-4 py-2 text-sm font-semibold text-white"
          : "rounded-full border border-[#D6DBDE] bg-white px-4 py-2 text-sm font-semibold text-[#5A656B] hover:bg-[#EEF1F2]"
      }
    >
      {children}
      <span className={`ml-1.5 text-xs font-bold ${active ? "opacity-70" : "text-[#9AA2A6]"}`}>
        {count}
      </span>
    </button>
  );
}

function EmptyShelf({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-[#E5E9EB] bg-white p-6 text-sm text-[#5A656B]">
      {children}
    </div>
  );
}

/**
 * Archived topics (POR §8) — collapsed at the foot of Browse so they're out of
 * the way but never lost. Each card keeps its full `⋯` menu, which offers
 * Restore in place of Archive while the topic is archived.
 */
function ArchivedShelf({
  topics,
  viewerZone,
  isAdmin,
}: {
  topics: BoxVM[];
  viewerZone: string;
  isAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const panelId = `${useId()}-archived`;

  return (
    <div className="rounded-2xl border border-[#E5E9EB] bg-[#FAFAFB] p-4">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={panelId}
        className="flex items-center gap-1.5 text-sm font-semibold text-[#5A656B] hover:text-[#0E151B]"
      >
        🗄 Archived
        <span className="text-xs font-bold text-[#9AA2A6]">{topics.length}</span>
        <span aria-hidden>{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div id={panelId} className="mt-4">
          <p className="mb-3 text-xs text-[#9AA2A6]">
            Hidden from the lists above. The creator or an admin can restore any of these from
            its <span aria-hidden>⋯</span> menu.
          </p>
          <Masonry boxes={topics} viewerZone={viewerZone} isAdmin={isAdmin} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * CSS-columns masonry. A rigid grid made one expanded card pin its row-mates to
 * its height (POR §1 #4); columns let each card take only the height it needs.
 * `break-inside-avoid` keeps a card whole, and the wrapper's bottom margin is
 * the column gutter's vertical half.
 */
function Masonry({
  boxes,
  viewerZone,
  isAdmin,
}: {
  boxes: BoxVM[];
  viewerZone: string;
  isAdmin: boolean;
}) {
  return (
    <div className="columns-1 gap-4 sm:columns-2 lg:columns-3">
      {boxes.map((b) => (
        <div key={b.id} className="mb-4 break-inside-avoid">
          <BoxCard box={b} viewerZone={viewerZone} isAdmin={isAdmin} />
        </div>
      ))}
    </div>
  );
}
