import type { ReactNode } from "react";

/**
 * A collapsible admin section card. Uses native <details>/<summary> so it needs
 * no client JS and is accessible by default. Collapsed unless defaultOpen.
 */
export function CollapsibleSection({
  title,
  count,
  defaultOpen = false,
  id,
  children,
}: {
  title: string;
  count?: number;
  defaultOpen?: boolean;
  id?: string;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={defaultOpen}
      className="group scroll-mt-20 rounded-2xl border border-[#E5E9EB] bg-white"
    >
      <summary className="flex cursor-pointer select-none items-center justify-between gap-3 p-6 [&::-webkit-details-marker]:hidden">
        <span className="font-display font-semibold text-[#0E151B]">
          {title}
          {typeof count === "number" ? (
            <span className="ml-1 text-[#9AA2A6]">({count})</span>
          ) : null}
        </span>
        <span className="text-sm text-[#9AA2A6] transition-transform group-open:rotate-90">▸</span>
      </summary>
      <div className="border-t border-[#EEF1F2] p-6">{children}</div>
    </details>
  );
}
