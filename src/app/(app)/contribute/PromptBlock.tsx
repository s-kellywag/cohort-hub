"use client";

import { useState } from "react";

/**
 * The prototype-handoff prompt shown on /contribute, with a copy button. Kept in
 * sync with the prompt shown on the Contribute page.
 */
export function PromptBlock({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-2xl border border-[#E5E9EB] bg-white">
      <div className="flex items-center justify-between border-b border-[#EEF1F2] px-4 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[#9AA2A6]">
          Handoff prompt
        </span>
        <button
          type="button"
          onClick={copy}
          className="rounded-md border border-[#D6DBDE] px-2.5 py-1 text-xs font-semibold text-[#023069] hover:bg-[#E7EDF1]"
        >
          {copied ? "Copied ✓" : "Copy"}
        </button>
      </div>
      <pre className="max-h-96 overflow-auto whitespace-pre-wrap px-4 py-3 text-xs leading-relaxed text-[#1E262C]">
        {prompt}
      </pre>
    </div>
  );
}
