/**
 * Admin choice of who sees a new post: their own cohort (default) or the
 * whole program (any cohort admin may post to every cohort).
 * Plain markup, so it works in server and client forms alike. The server
 * reads it with postCohort() from @/lib/cohort-scope.
 */
export function AudienceSelect({ className = "", all = false }: { className?: string; all?: boolean }) {
  return (
    <label className={`flex items-center gap-2 text-sm text-[#5A656B] ${className}`}>
      Who sees it:
      <select
        name="audience"
        defaultValue={all ? "all" : "own"}
        className="rounded-md border border-[#D6DBDE] bg-[#FAFAFB] px-2 py-1 text-[#0E151B]"
      >
        <option value="own">My cohort only</option>
        <option value="all">All cohorts</option>
      </select>
    </label>
  );
}
