"use client";

import { useState } from "react";

/** Copies prebuilt text to the clipboard (e.g. an email summary or recipient list). */
export function CopyPollSummary({ text, label = "Copy summary for email" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
        } catch {
          setCopied(false);
        }
      }}
      className="rounded-md border border-[#D6DBDE] px-2 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}
