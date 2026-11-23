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
