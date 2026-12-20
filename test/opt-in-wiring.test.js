// 3b opt-in wiring: the three human opt-in boxes (reminder / updates / name
// display) travel from the form through createAdoptionIssue to the salt-store
// PUT, the contact email reaches the store ONLY when a reminder or updates box
// is ticked (otherwise it is used for confirmation and never stored), the term
// expiry and disclosure version are stored, and the Witness toggle is an inert
// disabled preview that submits and stores nothing.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { createAdoptionIssue, validate } from "../api/_lib/adoptionCore.js";
import { fakeReferences } from "./fake-references.js";
import { putAdopterSalt } from "../api/_lib/saltStoreClient.js";
import { signToken, verifyToken } from "../api/_lib/adoptToken.js";

const REPO = path.resolve(import.meta.dirname, "..");
const DATE = "2026-10-27";
const base = { fullName: "Opt Adopter", email: "opt@example.org", countryRegion: "Canada", ageConfirmed: true };

// Runs the real createAdoptionIssue against a fake octokit (capturing the issue
// it would create) and a fake salt store (capturing the PUT args).
async function run(data) {
  const created = [];
  const octokit = {
    search: {
      issuesAndPullRequests: async ({ q }) =>
        q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } },
    },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: `https://example.invalid/i/${created.length}`, number: created.length } }; } },
  };
  let putArgs = null;
  const saltStore = { put: async (a) => { putArgs = a; return { ok: true, status: 201 }; } };
  const result = await createAdoptionIssue(
    octokit,
    { path: "person", data, adoptionDate: DATE, disclosureVersion: "consent-disclosure-1.3" },
    { saltStore, references: fakeReferences() },
  );
  return { putArgs, issue: created[0], result };
}

const capturePut = async (data) => (await run(data)).putArgs;

test("a reminder opt-in sends the email, the expiry, the flags and the disclosure version", async () => {
  const put = await capturePut({ ...base, remind: true, display: true });
  assert.strictEqual(put.email, "opt@example.org");
  assert.strictEqual(put.remind, true);
  assert.strictEqual(put.display, true);
  assert.strictEqual(put.expires, "2027-10-27");
  assert.strictEqual(put.disclosureVersion, "consent-disclosure-1.3");
});

test("an updates opt-in also sends the email", async () => {
  const put = await capturePut({ ...base, updates: true });
  assert.strictEqual(put.email, "opt@example.org");
  assert.strictEqual(put.updates, true);
});

test("with neither reminder nor updates, the email is NOT stored (confirmation-only)", async () => {
  const put = await capturePut({ ...base, remind: false, updates: false, display: true });
  assert.strictEqual(put.email, undefined, "email withheld from the salt store");
  assert.strictEqual(put.display, true, "display still travels — it needs no email");
  assert.strictEqual(put.expires, "2027-10-27");
});

test("putAdopterSalt sends only the fields present and maps disclosure_version", async () => {
  const sent = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => { sent.push(JSON.parse(opts.body)); return { status: 201 }; };
  const env = { UPD_SIGNING_SERVICE_URL: "https://svc", UPD_SIGNING_SERVICE_TOKEN: "t" };
  try {
    await putAdopterSalt(
      { reference: "UPD-2026-0007", name: "N", saltHex: "a".repeat(32), email: "e@x.co",
        remind: true, updates: false, display: true, expires: "2027-10-27", disclosureVersion: "consent-disclosure-1.3" },
      env,
    );
    const body = sent[0];
    assert.strictEqual(body.email, "e@x.co");
    assert.strictEqual(body.remind, true);
    assert.strictEqual(body.updates, false);
    assert.strictEqual(body.display, true);
    assert.strictEqual(body.expires, "2027-10-27");
    assert.strictEqual(body.disclosure_version, "consent-disclosure-1.3");
    assert.ok(!("disclosureVersion" in body), "the camelCase key is not sent to the service");

    sent.length = 0;
    await putAdopterSalt({ reference: "UPD-2026-0008", name: "N", saltHex: "b".repeat(32) }, env);
    assert.deepStrictEqual(Object.keys(sent[0]).sort(), ["name", "reference", "salt"], "no optional fields → only the three required");
  } finally {
    global.fetch = realFetch;
  }
});

test("the three boxes survive api/adopt validation and the signed confirmation token", () => {
  process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";
  const data = { ...base, remind: true, updates: true, display: true };
  // validate() neither rejects nor drops the opt-in fields.
  assert.strictEqual(validate("person", data), null, "validate() accepts the opt-in fields");
  // They survive the HMAC confirmation-token round-trip intact (adopt → confirm).
  const token = signToken({
    path: "person", date: DATE, tier: "individual", data,
    consent: { granted: true, at: "2026-10-27T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
  });
  const v = verifyToken(token);
  assert.ok(v.ok, v.reason);
  assert.strictEqual(v.payload.data.remind, true);
  assert.strictEqual(v.payload.data.updates, true);
  assert.strictEqual(v.payload.data.display, true);
  assert.strictEqual(v.payload.data.email, "opt@example.org");
});

test("the public issue — and so the ledger row — carries no email value and no opt-in selections", async () => {
  const { issue, putArgs } = await run({ ...base, remind: true, updates: true, display: true });
  // Sanity: the selections DID reach the private salt store.
  assert.strictEqual(putArgs.email, "opt@example.org");
  assert.strictEqual(putArgs.display, true);
  // But nothing of them reaches the PUBLIC issue (title, body, labels) — and the
  // ledger row is derived from this body, so it carries none either.
  const labels = JSON.stringify(issue.labels || []);
  for (const field of [issue.title, issue.body, labels]) {
    assert.ok(!field.includes("opt@example.org"), "no email value in the public issue");
  }
  assert.ok(!/\bremind\b/i.test(issue.body), "no reminder selection in the body");
  assert.ok(!/opt-in|stewardship-update|"display"|display:\s*true/i.test(issue.body), "no opt-in selections in the body");
});

test("the Witness toggle is a disabled preview — no witness field is sent or stored", () => {
  const adopt = fs.readFileSync(path.join(REPO, "src", "Adopt.jsx"), "utf8");
  assert.ok(!/update\(\s*["']witness/i.test(adopt), "nothing writes a witness field to form state");
  assert.ok(!/\bwitness\s*:/i.test(adopt), "no witness key in the form state objects");
  assert.ok(!/data\.witness/i.test(adopt), "no witness field read from submission data");

  // The preview container is aria-disabled and carries no checkbox input.
  assert.match(adopt, /adopt-form-toggle-disabled[^>]*aria-disabled="true"/);
  const i = adopt.indexOf('aria-disabled="true"');
  const block = adopt.slice(i, adopt.indexOf("</div>", i) + 6);
  assert.ok(!block.includes("<input"), "the Witness preview must have no <input>");

  // The three live boxes bind to remind / updates / display only.
  for (const [o, d] of [["reminder", "remind"], ["updates", "updates"], ["display", "display"]]) {
    assert.ok(adopt.includes(`box("${o}", "${d}")`), `opt-in ${o} → ${d} is wired`);
  }
});
