import assert from "node:assert/strict";
import { test } from "node:test";
import {
  RESOURCE_KINDS,
  groupResourcesByKind,
  normalizeResourceKind,
  resourceKindMeta,
} from "./resources.ts";

// ---- resourceKindMeta ----

test("resourceKindMeta: every known kind has a label, icon and unique order", () => {
  const orders = RESOURCE_KINDS.map((k) => resourceKindMeta(k).order);
  assert.deepEqual(orders, [...orders].sort((a, b) => a - b)); // canonical order matches the array
  assert.equal(new Set(orders).size, RESOURCE_KINDS.length);
  for (const k of RESOURCE_KINDS) {
    const meta = resourceKindMeta(k);
    assert.ok(meta.label.length > 0);
    assert.ok(meta.icon.length > 0);
  }
});

test("resourceKindMeta: labels match the POR wording", () => {
  assert.equal(resourceKindMeta("slides").label, "Slides");
  assert.equal(resourceKindMeta("reading").label, "Reading");
  assert.equal(resourceKindMeta("recording").label, "Recording");
  assert.equal(resourceKindMeta("notes").label, "Notes");
  assert.equal(resourceKindMeta("exam_prep").label, "Exam prep");
  assert.equal(resourceKindMeta("other").label, "Other");
});

test("resourceKindMeta: legacy/unknown values fall back to the 'other' bucket", () => {
  assert.deepEqual(resourceKindMeta("nonsense"), resourceKindMeta("other"));
  assert.deepEqual(resourceKindMeta(""), resourceKindMeta("other"));
  assert.deepEqual(resourceKindMeta("SLIDES"), resourceKindMeta("other")); // stored values are lowercase
});

test("normalizeResourceKind: null/undefined/unknown → 'other', known passes through", () => {
  assert.equal(normalizeResourceKind(null), "other");
  assert.equal(normalizeResourceKind(undefined), "other");
  assert.equal(normalizeResourceKind("mystery"), "other");
  assert.equal(normalizeResourceKind("exam_prep"), "exam_prep");
});

// ---- groupResourcesByKind ----

interface Item {
  id: string;
  kind?: string | null;
}

const item = (id: string, kind?: string | null): Item => ({ id, kind });

test("groupResourcesByKind: empty input → empty array", () => {
  assert.deepEqual(groupResourcesByKind([]), []);
});

test("groupResourcesByKind: returns groups in canonical order regardless of input order", () => {
  const groups = groupResourcesByKind([
    item("a", "other"),
    item("b", "exam_prep"),
    item("c", "slides"),
    item("d", "recording"),
    item("e", "notes"),
    item("f", "reading"),
  ]);
  assert.deepEqual(
    groups.map((g) => g.kind),
    ["slides", "reading", "recording", "notes", "exam_prep", "other"],
  );
});

test("groupResourcesByKind: drops empty groups", () => {
  const groups = groupResourcesByKind([item("a", "notes"), item("b", "slides")]);
  assert.deepEqual(
    groups.map((g) => g.kind),
    ["slides", "notes"],
  );
  assert.ok(groups.every((g) => g.items.length > 0));
});

test("groupResourcesByKind: preserves within-group input order", () => {
  const groups = groupResourcesByKind([
    item("n1", "notes"),
    item("s1", "slides"),
    item("n2", "notes"),
    item("s2", "slides"),
    item("n3", "notes"),
  ]);
  const notes = groups.find((g) => g.kind === "notes")!;
  const slides = groups.find((g) => g.kind === "slides")!;
  assert.deepEqual(notes.items.map((i) => i.id), ["n1", "n2", "n3"]);
  assert.deepEqual(slides.items.map((i) => i.id), ["s1", "s2"]);
});

test("groupResourcesByKind: legacy null / missing / unknown kinds bucket into 'other'", () => {
  const groups = groupResourcesByKind([
    item("legacy-null", null),
    item("missing"),
    item("unknown", "folder"),
    item("explicit", "other"),
  ]);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].kind, "other");
  assert.deepEqual(groups[0].items.map((i) => i.id), [
    "legacy-null",
    "missing",
    "unknown",
    "explicit",
  ]);
});

test("groupResourcesByKind: carries the label and icon for each group", () => {
  const [group] = groupResourcesByKind([item("a", "recording")]);
  assert.equal(group.label, "Recording");
  assert.equal(group.icon, resourceKindMeta("recording").icon);
});

test("groupResourcesByKind: does not mutate or alias the input array", () => {
  const input = [item("a", "slides"), item("b", "notes")];
  const groups = groupResourcesByKind(input);
  groups[0].items.push(item("injected", "slides"));
  assert.equal(input.length, 2);
});
