import assert from "node:assert/strict";
import { test } from "node:test";
import { decideVote, voteErrorMessage } from "./vote-logic.ts";

test("no existing vote → insert", () => {
  assert.equal(decideVote(null, "Yes"), "insert");
  assert.equal(decideVote(undefined, "Yes"), "insert");
});

test("tapping the same option again → withdraw", () => {
  assert.equal(decideVote({ choice: "Yes" }, "Yes"), "withdraw");
});

test("tapping a different option → switch", () => {
  assert.equal(decideVote({ choice: "Yes" }, "No"), "switch");
});

test("voteErrorMessage surfaces a closed-voting message for closed/voting errors", () => {
  assert.equal(voteErrorMessage("voting is closed"), "Voting is closed on this topic.");
  assert.equal(voteErrorMessage("topic CLOSED"), "Voting is closed on this topic.");
});

test("voteErrorMessage falls back to a generic retry message otherwise", () => {
  assert.equal(voteErrorMessage("network timeout"), "Couldn't record your vote — try again.");
});
