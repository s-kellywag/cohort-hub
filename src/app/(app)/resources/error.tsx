"use client";

/**
 * Friendly fallback for the Resources route. Backstops any uncaught error from a
 * page render or a server action — e.g. if a too-large upload body ever reaches
 * the framework's body-size limit (a 413 thrown before the action runs, which the
 * action itself can't catch). Without this the user would see an unhandled crash.
 */
export default function ResourcesError({ reset }: { reset: () => void }) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-[#E7C9C4] bg-[#FBEEEC] p-6 text-sm text-[#8A2B20]">
      <p className="font-display font-semibold text-[#C0392B]">Something went wrong on Resources.</p>
      <p className="mt-1">
        If you were uploading a file, it may not have gone through — try a smaller
        file (up to 15&nbsp;MB) or check your connection. Otherwise, please try again.
      </p>
      <button
        onClick={reset}
        className="mt-3 rounded-[10px] bg-[#C0392B] px-4 py-2 text-sm font-semibold text-white hover:bg-[#a32f22]"
      >
        Try again
      </button>
    </div>
  );
}
