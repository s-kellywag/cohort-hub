"use client";

import { useSyncExternalStore, type ReactNode } from "react";

// Tiny external store for "this hint was dismissed", backed by localStorage so a
// manual close sticks across navigations/reloads. useSyncExternalStore keeps it
// hydration-safe (server renders the hint; client reconciles to the stored state).
const KEY = (k: string) => `hint-dismissed:${k}`;
const listeners = new Set<() => void>();

function isDismissed(storageKey: string): boolean {
  try {
    return localStorage.getItem(KEY(storageKey)) === "1";
  } catch {
    return false;
  }
}

function dismiss(storageKey: string): void {
  try {
    localStorage.setItem(KEY(storageKey), "1");
  } catch {
    /* ignore (private mode etc.) */
  }
  listeners.forEach((l) => l());
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb);
  if (typeof window !== "undefined") window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    if (typeof window !== "undefined") window.removeEventListener("storage", cb);
  };
}

/**
 * A hint/callout the user can manually close (the ✕). Closing is remembered.
 * Render it only when the underlying task is still incomplete — combined, the
 * hint disappears either when the task is done (caller's condition) or when the
 * user dismisses it.
 */
export function DismissibleHint({
  storageKey,
  className = "",
  children,
}: {
  storageKey: string;
  className?: string;
  children: ReactNode;
}) {
  const dismissed = useSyncExternalStore(
    subscribe,
    () => isDismissed(storageKey),
    () => false,
  );
  if (dismissed) return null;

  return (
    <div className={`relative ${className}`}>
      <button
        type="button"
        onClick={() => dismiss(storageKey)}
        aria-label="Dismiss this hint"
        className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full text-base leading-none text-current opacity-50 hover:opacity-100"
      >
        ✕
      </button>
      <div className="pr-6">{children}</div>
    </div>
  );
}
