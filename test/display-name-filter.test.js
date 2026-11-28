// The offensive display-name gate: the vendored blocklist is unmodified, the
// normalisation folds accents/confusables/leet, matching is whole-word with the
// allow-list honoured, and the gate wires into an adoption so a blocked name only
// turns display off (the adoption still completes) and never leaks the match.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";

import { isBlockedName, normalizeToTokens, _reloadListsForTest } from "../src/lib/displayNameFilter.js";
import { createAdoptionIssue } from "../api/_lib/adoptionCore.js";
import { fakeReferences } from "./fake-references.js";

const REPO = path.resolve(import.meta.dirname, "..");

test("the vendored blocklist is byte-identical to the pinned upstream (CC BY 4.0, LDNOOBW en)", () => {
  const raw = fs.readFileSync(path.join(REPO, "src", "data", "display-name-blocklist.txt"));
  const sha = crypto.createHash("sha256").update(raw).digest("hex");
  assert.strictEqual(sha, "af851ecef1d5f212caba17339b12ac39cc2fef7d78c74876f67237644fcee8bd",
    "the vendored copy must not be edited — re-verify against upstream commit 4638b970");
});

test("normalisation strips accents, folds confusables and leet, and tokenises on non-letters", () => {
  assert.deepStrictEqual(normalizeToTokens("Zoë Wāng"), ["zoe", "wang"]);
  assert.deepStrictEqual(normalizeToTokens("sh1t"), ["shit"]);          // leet 1 -> i
  assert.deepStrictEqual(normalizeToTokens("wh0re"), ["whore"]);        // leet 0 -> o
  assert.deepStrictEqual(normalizeToTokens("ѕhit"), ["shit"]);          // Cyrillic dze -> s
  assert.deepStrictEqual(normalizeToTokens("  Alice   Smith "), ["alice", "smith"]);
});

test("whole-word matching blocks real entries but spares words that merely contain one", () => {
  for (const bad of ["shit", "Bitch", "my WHORE shop", "blue waffle", "a blue waffle here"]) {
    assert.strictEqual(isBlockedName(bad), true, bad);
  }
  for (const ok of ["Dickinson", "Scunthorpe", "bass", "assassin", "Alice Smith", "Cockburn"]) {
    assert.strictEqual(isBlockedName(ok), false, ok);
  }
});

test("confusable/leet spellings do not walk past the gate", () => {
  for (const evasion of ["sh1t", "wh0re", "b1tch", "ѕhit", "$hit"]) {
    assert.strictEqual(isBlockedName(evasion), true, evasion);
  }
});

test("the allow-list lets ordinary names through; the slur-names stay blocked", () => {
  for (const name of ["Wang", "Dick", "Gay", "Santorum", "Butt", "Quim", "Zoë Wang", "Philip K. Dick"]) {
    assert.strictEqual(isBlockedName(name), false, `allow-listed: ${name}`);
  }
  for (const name of ["coon", "coons", "negro", "mong"]) {
    assert.strictEqual(isBlockedName(name), true, `kept blocked (slur that is also a name): ${name}`);
  }
});

test("isBlockedName returns only a boolean — never the matched word or the name", () => {
  assert.strictEqual(typeof isBlockedName("shit"), "boolean");
  assert.strictEqual(typeof isBlockedName("Alice"), "boolean");
});

// ── Wiring into an adoption (person path) ──
const DATE = "2026-10-27";
async function run(data) {
  const created = [];
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) =>
      q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } } },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: `https://example.invalid/i/${created.length}`, number: created.length } }; } },
  };
  let putArgs = null;
  const saltStore = { put: async (a) => { putArgs = a; return { ok: true, status: 201 }; } };
  const result = await createAdoptionIssue(
    octokit, { path: "person", data, adoptionDate: DATE, disclosureVersion: "consent-disclosure-1.3" }, { saltStore, references: fakeReferences() },
  );
  return { putArgs, issue: created[0], result };
}

test("display-on + an offensive name: adoption completes, display is forced off, flag is set", async () => {
  const { putArgs, result } = await run({ fullName: "Shit Example", email: "x@example.org", display: true });
  assert.strictEqual(putArgs.display, false, "display turned off by the gate");
  assert.strictEqual(result.displayBlocked, true, "the flag the page reads");
  assert.ok(result.reference, "the adoption still completed");
});

test("display-on + a clean name: display travels, flag is false", async () => {
  const { putArgs, result } = await run({ fullName: "Alice Example", email: "x@example.org", display: true });
  assert.strictEqual(putArgs.display, true);
  assert.strictEqual(result.displayBlocked, false);
});

test("display-off + an offensive name: the gate does not run (nothing was being shown)", async () => {
  const { putArgs, result } = await run({ fullName: "Shit Example", email: "x@example.org", display: false });
  assert.strictEqual(putArgs.display, false);
  assert.strictEqual(result.displayBlocked, false, "no block flag — the name was never going to show");
});

// Runs LAST: it moves cwd so the lists cannot be read, then restores. Isolated
// because the test runner runs each file in its own process.
test("FAIL-SAFE: if the lists cannot be read, every name is treated as blocked — adoption never throws", () => {
  const realCwd = process.cwd();
  try {
    process.chdir(os.tmpdir());      // no src/data here -> the read will fail
    _reloadListsForTest();           // drop the cache so the next call reloads from the bad cwd
    assert.strictEqual(isBlockedName("Alice"), true, "a clean name is blocked when the lists are unreadable");
    assert.strictEqual(isBlockedName("Wang"), true, "even an allow-listed name is blocked — display stays off, the safe default");
    assert.doesNotThrow(() => isBlockedName("anything"), "the gate must never throw");
  } finally {
    process.chdir(realCwd);
    _reloadListsForTest();           // restore real lists for any later run in this process
  }
});
