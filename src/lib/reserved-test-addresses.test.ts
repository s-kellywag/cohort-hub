// Guard: reserved-test-addresses.
//
// Every email address written into src/, docs/, scripts/, supabase/ or a root
// *.md file must be on a reserved, never-routable domain (RFC 2606/6761):
// example.com / .org / .edu, *.example or *.test. Real addresses come from
// environment variables, never source. This keeps real people's addresses out
// of the repo and keeps tests from ever emailing anyone.

import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { test } from "node:test";

const ROOT = join(import.meta.dirname, "..", "..");
const SCAN_DIRS = ["src", "tests", "docs", "scripts", "supabase"];
const SKIP_DIRS = new Set(["node_modules", ".git", ".next"]);
const BINARY = /\.(png|jpe?g|gif|webp|ico|pdf|docx?|xlsx?|pptx?|zip|woff2?|ttf|otf|mp4|mov|svg)$/i;

const ADDRESS = /[A-Za-z0-9._%+'-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
const RESERVED = /(^|\.)(example\.(com|org|edu|net)|example|test|invalid|localhost)$/i;
// Package names and git refs that look like addresses but are not.
const NOT_AN_ADDRESS = /^(supabase|types|tailwindcss|fullcalendar|next|eslint)\b/i;

function walk(dir: string, out: string[]): void {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return; // directory absent (e.g. tests/)
  }
  for (const name of entries) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) walk(full, out);
    else if (!BINARY.test(name)) out.push(full);
  }
}

test("every email address in the repo uses a reserved test domain", () => {
  const files: string[] = [];
  for (const d of SCAN_DIRS) walk(join(ROOT, d), files);
  for (const f of readdirSync(ROOT)) if (/\.md$/i.test(f)) files.push(join(ROOT, f));
  assert.ok(files.length > 50, "guard found too few files; check ROOT");

  const hits: string[] = [];
  for (const f of files) {
    const rel = relative(ROOT, f);
    readFileSync(f, "utf8")
      .split("\n")
      .forEach((line, i) => {
        for (const m of line.matchAll(ADDRESS)) {
          const domain = m[1].replace(/[.]+$/, "");
          if (NOT_AN_ADDRESS.test(domain)) continue;
          if (!RESERVED.test(domain)) hits.push(`${rel}:${i + 1}: ${m[0]}`);
        }
      });
  }
  assert.deepEqual(
    hits,
    [],
    "Non-reserved email addresses found. Use e.g. student01@cohort.example, or an env var for real addresses:\n" +
      hits.join("\n"),
  );
});
