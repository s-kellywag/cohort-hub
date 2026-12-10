"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
function localPart(): string {
  const h = new Date().getHours();
  return h < 5 ? "evening" : h < 12 ? "morning" : h < 18 ? "afternoon" : "evening";
}

/**
 * Time-of-day greeting from the viewer's local clock. useSyncExternalStore lets
 * us render a stable "day" on the server/first paint and the real local part on
 * the client with no hydration mismatch and no setState-in-effect.
 */
export function HeroGreeting({ firstName }: { firstName: string }) {
  const part = useSyncExternalStore(subscribe, localPart, () => "day");
  return (
    <>
      Good {part}, {firstName} 👋
    </>
  );
}
