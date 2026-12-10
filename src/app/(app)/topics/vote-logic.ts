// Pure voting decision logic, extracted from castVote in actions.ts (a
// "use server" file where non-action exports aren't allowed). The DB writes
// stay in the action; the branch choice and error mapping are decided here.

export type VoteAction = "withdraw" | "switch" | "insert";

/**
 * Given a member's existing vote (if any) and the option they just tapped,
 * decide what to do:
 *  - tap the same option again → withdraw,
 *  - tap a different option     → switch,
 *  - no prior vote              → insert.
 */
export function decideVote(
  existing: { choice: string } | null | undefined,
  choice: string,
): VoteAction {
  if (existing && existing.choice === choice) return "withdraw";
  if (existing) return "switch";
  return "insert";
}

/** Map a DB error message to the member-facing vote error string. */
export function voteErrorMessage(dbMessage: string): string {
  return /closed|voting/i.test(dbMessage)
    ? "Voting is closed on this topic."
    : "Couldn't record your vote — try again.";
}
