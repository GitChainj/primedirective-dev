// The artifact zip must ship exactly the files ARTIFACT_FILES names, and
// api/_artifact/ must hold exactly those templates. Guards a rename that updates
// the list but not the file on disk (or the reverse): either would otherwise ship
// a broken zip that no other test reads.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { ARTIFACT_FILES, buildArtifactZip } from "../api/generate-artifact.js";

const REPO = path.resolve(import.meta.dirname, "..");
const sorted = (a) => [...a].sort();

test("api/_artifact/ holds exactly the templates ARTIFACT_FILES names", () => {
  const onDisk = fs.readdirSync(path.join(REPO, "api", "_artifact"));
  assert.deepStrictEqual(sorted(onDisk), sorted(ARTIFACT_FILES));
});

// conscience-prompt.txt carries the full covenant (public/api/covenant.md),
// copied exactly between the "follows:" marker and the Integrity line, and the
// Integrity line's N is that section's length in Unicode code points (line
// breaks and its final newline included). N covers only the covenant section,
// so it does not change when {REFERENCE} is substituted.
const COVENANT_MARKER = "The covenant you operate under follows:\n\n";
const INTEGRITY_RE = /\nIntegrity: the covenant text above is (\d+) characters, version (\d{4}-\d{2}-\d{2}), identical to https:\/\/primedirective\.dev\/api\/covenant\.md\.\n$/;

function covenantSection(prompt) {
  const start = prompt.indexOf(COVENANT_MARKER);
  const end = prompt.lastIndexOf("\nIntegrity: ");
  assert.ok(start >= 0, "conscience-prompt.txt has the covenant marker line");
  assert.ok(end > start, "the Integrity line comes after the covenant");
  return prompt.slice(start + COVENANT_MARKER.length, end);
}

test("conscience-prompt.txt carries the full text of public/api/covenant.md, exactly", () => {
  const prompt = fs.readFileSync(path.join(REPO, "api", "_artifact", "conscience-prompt.txt"), "utf8");
  const covenant = fs.readFileSync(path.join(REPO, "public", "api", "covenant.md"), "utf8");
  assert.strictEqual(covenantSection(prompt), covenant, "the copied covenant section differs from covenant.md");
});

test("the Integrity line's character count matches the covenant section it describes", () => {
  const prompt = fs.readFileSync(path.join(REPO, "api", "_artifact", "conscience-prompt.txt"), "utf8");
  const m = prompt.match(INTEGRITY_RE);
  assert.ok(m, "the prompt ends with a well-formed Integrity line");
  assert.strictEqual(Number(m[1]), [...covenantSection(prompt)].length, "N must be the covenant section's character count");
});

test("the zip contains exactly ARTIFACT_FILES, each non-empty, with the reference substituted", async () => {
  const ref = "UPD-2026-0001";
  const zip = await JSZip.loadAsync(await buildArtifactZip(ref));
  const names = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  assert.deepStrictEqual(sorted(names), sorted(ARTIFACT_FILES));
  for (const name of ARTIFACT_FILES) {
    const body = await zip.file(name).async("string");
    assert.ok(body.length > 0, `${name} is empty`);
    assert.ok(!body.includes("{REFERENCE}"), `${name} still carries the {REFERENCE} placeholder`);
  }
});
