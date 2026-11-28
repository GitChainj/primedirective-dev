// nameDisplayed travels on BOTH returns of createAdoptionIssue, so a second
// confirmation renders the same Mark as the first.
//
// WHICH PATH A SECOND CONFIRMATION ACTUALLY TAKES: on the person and
// organisation paths every confirmation draws a fresh salt, so the commitment —
// and the adoption hash — differ each time; the dedupe search never matches, and
// a second confirmation of the same token goes through the NEW-ISSUE path (a
// second issue with a new reference), not the `reused: true` return. The reused
// return is reachable in practice only by an ordinary ai-system adoption, whose
// hash is name-based and repeatable. Both are pinned here.

import test from "node:test";
import assert from "node:assert";
import { createAdoptionIssue } from "../api/_lib/adoptionCore.js";
import { fakeReferences } from "./fake-references.js";

const DATE = "2026-11-26";

function fakeOctokit({ dedupeMatch = null } = {}) {
  const created = [];
  return {
    created,
    search: { issuesAndPullRequests: async ({ q }) =>
      q.includes("in:body")
        ? (dedupeMatch ? { data: { total_count: 1, items: [dedupeMatch] } } : { data: { total_count: 0, items: [] } })
        : { data: { total_count: created.length } } },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: `https://example.invalid/i/${created.length}`, number: created.length } }; } },
  };
}
const saltStore = { put: async () => ({ ok: true, status: 201 }) };

test("[person, opted in, confirms twice — new-issue path both times] the same named Mark both times", async () => {
  const data = { fullName: "Qzr Opted In", email: "p@example.org", display: true };
  const octokit = fakeOctokit();
  const references = fakeReferences();
  const first = await createAdoptionIssue(octokit, { path: "person", data, adoptionDate: DATE }, { saltStore, references });
  const second = await createAdoptionIssue(octokit, { path: "person", data, adoptionDate: DATE }, { saltStore, references });
  assert.strictEqual(first.reused, false);
  assert.strictEqual(second.reused, false, "a fresh salt means a new hash: the second confirmation is NOT a reuse");
  assert.strictEqual(first.nameDisplayed, true);
  assert.strictEqual(second.nameDisplayed, true, "same display condition, same named Mark");
});

test("[ai-system, duplicate — reused: true path] carries nameDisplayed, equal to the first return", async () => {
  const data = {
    submissionType: "independent", aiName: "Qzr Reuse Agent", platform: "P",
    adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ", briefStatement: "S",
  };
  const octokit0 = fakeOctokit();
  const references = fakeReferences();
  const first = await createAdoptionIssue(octokit0, { path: "ai-system", data, adoptionDate: DATE }, { references });
  const genuine = { number: 7, html_url: "https://example.invalid/i/7", body: octokit0.created[0].body };
  const again = await createAdoptionIssue(fakeOctokit({ dedupeMatch: genuine }), { path: "ai-system", data, adoptionDate: DATE }, { references });
  assert.strictEqual(again.reused, true);
  assert.ok("nameDisplayed" in again, "the reused return carries nameDisplayed");
  assert.strictEqual(again.nameDisplayed, first.nameDisplayed);
  assert.strictEqual(again.nameDisplayed, false, "an AI never displays through this flag");
});
