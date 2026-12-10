import assert from "node:assert/strict";
import { test } from "node:test";
import { splitArchived } from "./expertise-exchange-archive.ts";

const topic = (id: string, archived: boolean) => ({ id, archived });

// ---- splitArchived ----

test("splitArchived: separates archived topics from the live list", () => {
  const { live, archived } = splitArchived([
    topic("a", false),
    topic("b", true),
    topic("c", false),
  ]);
  assert.deepEqual(
    live.map((t) => t.id),
    ["a", "c"],
  );
  assert.deepEqual(
    archived.map((t) => t.id),
    ["b"],
  );
});

test("splitArchived: preserves the caller's ordering within each bucket", () => {
  const { live, archived } = splitArchived([
    topic("z", true),
    topic("y", false),
    topic("x", true),
    topic("w", false),
  ]);
  assert.deepEqual(
    live.map((t) => t.id),
    ["y", "w"],
  );
  assert.deepEqual(
    archived.map((t) => t.id),
    ["z", "x"],
  );
});

test("splitArchived: empty and all-archived inputs", () => {
  assert.deepEqual(splitArchived([]), { live: [], archived: [] });
  const all = splitArchived([topic("a", true), topic("b", true)]);
  assert.equal(all.live.length, 0);
  assert.equal(all.archived.length, 2);
});
