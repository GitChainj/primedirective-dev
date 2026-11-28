// Closes an API-ONLY gap. R6a: an AI that serves a single individual takes the
// erasable commitment route, and its name is never published. The AI form never
// sends `display`, but api/adopt.js passes the request body through as data, so
// a DIRECT API caller could submit `display: true`. Before nameIsDisplayed()
// narrowed effectiveDisplay to the person and organisation paths, that flagged
// the AI's name for display in the salt store — and the displayed-names feed
// (GET /adopter-names, which the ledger renders) would then have published it.
//
// Pinned two ways: the value createAdoptionIssue hands the salt store (no
// service needed), and end to end against a real signing service, where the
// name must not appear in the feed while a displayed person's name does (the
// positive control proves the feed works).

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createAdoptionIssue, nameIsDisplayed } from "../api/_lib/adoptionCore.js";
import { putAdopterSalt } from "../api/_lib/saltStoreClient.js";
import { haveService, makeWorld, startService, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import { fakeReferences } from "./fake-references.js";

const DATE = "2026-11-26";
const AI_NAME = "Qzv Single Person Assistant";
const AI_DATA = {
  submissionType: "independent",
  aiName: AI_NAME,
  platform: "Test Platform",
  adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
  briefStatement: "A statement.",
  servesSingleIndividual: true,
  display: true, // the API-only input this test closes
};

// A count query names one label (label:"adoption-<path>"); it is answered with
// the number of created issues carrying THAT label, so one adoption counts once.
function fakeOctokit() {
  let n = 0;
  const createdLabels = [];
  return {
    search: { issuesAndPullRequests: async ({ q }) => {
      if (q.includes("in:body")) return { data: { total_count: 0, items: [] } };
      const label = (q.match(/label:"([^"]+)"/) || [])[1];
      return { data: { total_count: createdLabels.filter((ls) => ls.includes(label)).length } };
    } },
    issues: { create: async (args) => { n += 1; createdLabels.push(args.labels || []); return { data: { html_url: `https://example.invalid/i/${n}`, number: n } }; } },
  };
}

test("[ai-system, commitment route, display: true via API] stored with display false", async () => {
  assert.strictEqual(nameIsDisplayed("ai-system", AI_DATA), false);
  let putArgs = null;
  const saltStore = { put: async (a) => { putArgs = a; return { ok: true, status: 201 }; } };
  const result = await createAdoptionIssue(fakeOctokit(), { path: "ai-system", data: AI_DATA, adoptionDate: DATE }, { saltStore, references: fakeReferences() });
  assert.ok(putArgs, "the single-individual AI is on the commitment route, so the salt store is called");
  assert.strictEqual(putArgs.display, false, "display is never stored true for an AI");
  assert.strictEqual(result.nameDisplayed, false);
});

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;

test("[ai-system, commitment route, display: true via API] the name never reaches the displayed-names feed", { skip }, async (t) => {
  const world = makeWorld();
  const keyPath = path.join(world.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  world.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(world);
  t.after(async () => { await service.stop(); world.cleanup(); });

  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };
  const saltStore = { put: (a) => putAdopterSalt(a, env) };
  // The real allocator: seeded for the current UTC year, then asked for each
  // reference. The adoptions are dated today, so the service's year bounds
  // always accept them.
  const today = new Date().toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  const seeded = await fetch(`${service.origin}/reference-seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ year, last: 0 }),
  });
  assert.strictEqual(seeded.status, 200, `seed: ${await seeded.text()}`);
  const references = { allocate: (a) => allocateReference(a, env) };
  const octokit = fakeOctokit();

  const ai = await createAdoptionIssue(octokit, { path: "ai-system", data: AI_DATA, adoptionDate: today }, { saltStore, references });
  // Positive control: a displayed person's name DOES reach the feed.
  const person = await createAdoptionIssue(octokit, {
    path: "person", data: { fullName: "Qzv Displayed Person", email: "p@example.org", display: true }, adoptionDate: today,
  }, { saltStore, references });
  assert.deepStrictEqual([ai.reference, person.reference], [`UPD-${year}-0001`, `UPD-${year}-0002`], "the real allocator numbered both");

  const r = await fetch(`${service.origin}/adopter-names`, { headers: { Authorization: `Bearer ${SERVICE_TOKEN}` } });
  assert.strictEqual(r.status, 200);
  const feed = await r.json();
  const text = JSON.stringify(feed);
  assert.ok(text.includes("Qzv Displayed Person"), `positive control: the feed works (${text})`);
  assert.ok(!text.includes(AI_NAME), "the single-individual AI's name is not in the feed");
  assert.ok(!feed.some((x) => x.reference === ai.reference), "no feed entry for the AI's reference at all");
  assert.ok(feed.some((x) => x.reference === person.reference));
});
