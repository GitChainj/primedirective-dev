// C8: the adopt flow stores the salt fail-closed and publishes a commitment, not
// a name, on non-AI paths. Exercised through the real createAdoptionIssue with an
// injected fake octokit and fake saltStore, so the actual code path is covered.
//
// Not covered here, deliberately:
//   (g) the adopt-confirm 503 path — adopt-confirm.js constructs Octokit
//       internally and imports createAdoptionIssue statically; it has no seam,
//       and the salt-put is only reached after a working octokit. The
//       fail-closed throw is proven at its origin by (b)/(c) below, so the
//       guarantee is not left uncovered. Not refactoring the handler to test it.
//   (i) send-welcome.js forwarding — covered elsewhere now: the welcome email
//       carries no salt at all (test/salt-panel.test.js), so (h) asserts the
//       absence rather than the old salt block.

import test from "node:test";
import assert from "node:assert";

import { createAdoptionIssue } from "../api/_lib/adoptionCore.js";
import { fakeReferences } from "./fake-references.js";
import { fakeContacts } from "./fake-contacts.js";
import { putAdopterSalt, SaltStoreUnavailableError } from "../api/_lib/saltStoreClient.js";
import { welcomeEmailHtml } from "../api/_lib/email.js";
import { computeCommitmentHash } from "../src/lib/adoptionHash.js";
import { verifyAdopterCommitment } from "../src/lib/adopterCommitment.js";
import { CONSCIENCE_SHA256 } from "../src/lib/conscienceVersion.js";

const DATE = "2026-10-27";

// A fake octokit: dedupe query (in:body) never matches, so creation proceeds; the
// count query returns `counts`; issues.create records args and the call order.
function fakeOctokit({ order = [], counts = 0 } = {}) {
  const created = [];
  return {
    created,
    search: {
      issuesAndPullRequests: async ({ q }) =>
        q.includes("in:body")
          ? { data: { total_count: 0, items: [] } }
          : { data: { total_count: counts } },
    },
    issues: {
      create: async (args) => {
        order.push("create");
        created.push(args);
        return { data: { html_url: `https://example.invalid/issues/${created.length}`, number: created.length } };
      },
    },
  };
}

const bodyHashOf = (body) => (body.match(/\*\*Adoption hash:\*\* ([0-9a-f]{64})/) || [])[1];

async function assertCommitmentRow(path, data, expectedName, forbidden = []) {
  const order = [];
  let putArgs = null;
  const saltStore = { put: async (a) => { order.push("put"); putArgs = a; return { ok: true, status: 201 }; } };
  const octokit = fakeOctokit({ order });
  const contacts = fakeContacts({ events: order });

  const result = await createAdoptionIssue(octokit, { path, data, adoptionDate: DATE }, { saltStore, contacts, references: fakeReferences() });
  const issue = octokit.created[0];

  // The salt (and, for an organisation, its contact) is stored BEFORE anything
  // is published.
  assert.deepStrictEqual(order, path === "organisation" ? ["put", "contact", "create"] : ["put", "create"],
    "saltStore.put (and the contact) must run before issues.create");

  // Title carries the reference, never the name.
  assert.ok(issue.title.includes(result.reference), "title must carry the reference");
  assert.ok(!issue.title.includes(expectedName), "title must not carry the name");

  // Body carries no name, and the four Verification labels verbatim.
  assert.ok(!issue.body.includes(expectedName), "body must not carry the name");
  assert.ok(!issue.body.includes("**Name:**"), "body must have no Name line");
  for (const f of forbidden) {
    assert.ok(!issue.body.includes(f), `body must not contain ${JSON.stringify(f)}`);
    assert.ok(!issue.title.includes(f), `title must not contain ${JSON.stringify(f)}`);
  }
  assert.match(issue.body, /\*\*Adopter commitment:\*\* sha256-salted:[0-9a-f]{64}/);
  assert.match(issue.body, /\*\*Commitment recipe:\*\* UPD-ADOPTER-v1/);
  assert.match(issue.body, /\*\*Hash recipe:\*\* UPD-ADOPT-COMMIT-v1/);
  assert.match(issue.body, /\*\*Adoption hash:\*\* [0-9a-f]{64}/);

  // The body's Adoption hash is computeCommitmentHash over the same inputs —
  // closes the call-site drift gap.
  const expectedHash = await computeCommitmentHash({
    adopter_commitment: result.adopterCommitment, path, date: DATE, conscienceVersion: CONSCIENCE_SHA256,
  });
  assert.strictEqual(bodyHashOf(issue.body), expectedHash, "body hash must equal computeCommitmentHash over the same inputs");
  assert.strictEqual(result.hash, expectedHash);

  // The salt store received the reference, the cleartext name, and a 16-byte salt.
  assert.strictEqual(putArgs.reference, result.reference);
  assert.strictEqual(putArgs.name, expectedName);
  assert.match(putArgs.saltHex, /^[0-9a-f]{32}$/);

  // The published commitment verifies against the name + salt the adopter holds.
  assert.ok(await verifyAdopterCommitment(expectedName, Buffer.from(result.saltHex, "hex"), result.adopterCommitment));

  // The return carries the adopter's own copy.
  assert.match(result.adopterCommitment, /^sha256-salted:[0-9a-f]{64}$/);
  assert.match(result.saltHex, /^[0-9a-f]{32}$/);
  assert.strictEqual(result.hashRecipe, "UPD-ADOPT-COMMIT-v1");
}

test("(a) person: salt stored before publish; commitment, not name, in title/body", async () => {
  await assertCommitmentRow("person", { fullName: "Example Person", email: "p@example.com", countryRegion: "Testland" }, "Example Person");
});

test("(d) organisation: same treatment as person", async () => {
  await assertCommitmentRow(
    "organisation",
    { organisationName: "Example Org", orgType: "unregistered", representativeName: "A Rep", representativeRole: "Lead", email: "o@example.com", size: "2-10" },
    "Example Org",
    ["A Rep"],
  );
});

for (const status of [503, 409]) {
  test(`(b/c) non-AI: a salt-store ${status} fails closed — throws and creates nothing`, async () => {
    const order = [];
    const octokit = fakeOctokit({ order });
    const saltStore = { put: async () => { order.push("put"); return { ok: false, status, reason: `http_${status}` }; } };
    await assert.rejects(
      createAdoptionIssue(octokit, { path: "person", data: { fullName: "Example Person", email: "p@example.com" }, adoptionDate: DATE }, { saltStore, references: fakeReferences() }),
      (e) => e instanceof SaltStoreUnavailableError && e.status === status,
    );
    assert.strictEqual(octokit.created.length, 0, "no issue may be created when the salt store fails");
  });
}

test("(e) ai-system: no salt-store call; name kept; no commitment line; no salt in return", async () => {
  const order = [];
  let putCalled = false;
  const octokit = fakeOctokit({ order });
  const saltStore = { put: async () => { putCalled = true; return { ok: true, status: 201 }; } };
  const data = {
    aiName: "Example Agent",
    platform: "OpenAI gpt-4o",
    adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
    submissionType: "independent",
    briefStatement: "Why this AI adopts.",
  };
  const result = await createAdoptionIssue(octokit, { path: "ai-system", data, adoptionDate: DATE }, { saltStore, references: fakeReferences() });
  const issue = octokit.created[0];
  assert.strictEqual(putCalled, false, "ai-system must not touch the salt store");
  assert.ok(issue.title.includes("Example Agent"), "ai-system title keeps the name");
  assert.match(issue.body, /\*\*Name:\*\* Example Agent/);
  assert.ok(!issue.body.includes("Adopter commitment"), "ai-system has no commitment line");
  assert.strictEqual(result.saltHex, undefined);
  assert.strictEqual(result.adopterCommitment, undefined);
});

test("(e2) ai-system serving a single individual: ERASABLE hybrid — commitment + salt, name withheld, DID kept", async () => {
  const order = [];
  let putArgs = null;
  const saltStore = { put: async (a) => { order.push("put"); putArgs = a; return { ok: true, status: 201 }; } };
  const octokit = fakeOctokit({ order });
  const did = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
  const data = {
    aiName: "Companion Agent",
    platform: "OpenAI gpt-4o",
    adopterDid: did,
    submissionType: "independent",
    briefStatement: "Why this AI adopts.",
    servesSingleIndividual: true,
  };
  const result = await createAdoptionIssue(octokit, { path: "ai-system", data, adoptionDate: DATE }, { saltStore, references: fakeReferences() });
  const issue = octokit.created[0];

  // Erasable route: the salt is stored before publication, exactly like a person.
  assert.deepStrictEqual(order, ["put", "create"], "the salt must be stored before the issue is created");
  assert.strictEqual(putArgs.name, "Companion Agent", "the cleartext name goes only to the salt store");
  assert.match(putArgs.saltHex, /^[0-9a-f]{32}$/);

  // The cleartext name appears nowhere public — not the title, not the body.
  assert.ok(issue.title.includes(result.reference), "title carries the reference");
  assert.ok(!issue.title.includes("Companion Agent"), "title must not carry the AI's name");
  assert.ok(!issue.body.includes("Companion Agent"), "body must not carry the AI's name in cleartext");
  assert.match(issue.body, /\*\*Name:\*\* Published as a salted commitment/, "the Name line is the commitment note, not the name");

  // The commitment shape is published, AND the identity key is kept (the hybrid).
  assert.match(issue.body, /\*\*Adopter commitment:\*\* sha256-salted:[0-9a-f]{64}/);
  assert.match(issue.body, /\*\*Hash recipe:\*\* UPD-ADOPT-COMMIT-v1/);
  assert.match(issue.body, new RegExp(`\\*\\*Adopter DID:\\*\\* ${did}`), "the AI keeps its did:key — still challengeable");

  // The hash commits to the commitment (not the name), and the return carries the
  // salt the adopter must save (it is what erasure destroys).
  const expectedHash = await computeCommitmentHash({
    adopter_commitment: result.adopterCommitment, path: "ai-system", date: DATE, conscienceVersion: CONSCIENCE_SHA256,
  });
  assert.strictEqual(result.hash, expectedHash);
  assert.strictEqual(result.hashRecipe, "UPD-ADOPT-COMMIT-v1");
  assert.match(result.saltHex, /^[0-9a-f]{32}$/);
  assert.ok(await verifyAdopterCommitment("Companion Agent", Buffer.from(result.saltHex, "hex"), result.adopterCommitment));
});

test("(f) saltStoreClient: not_configured makes no fetch; status/reason mapping", async () => {
  const realFetch = globalThis.fetch;
  try {
    let fetchCalled = false;
    globalThis.fetch = async () => { fetchCalled = true; return { status: 201 }; };
    const body = { reference: "UPD-2026-T1", name: "X", saltHex: "00".repeat(16) };

    assert.deepStrictEqual(await putAdopterSalt(body, {}), { ok: false, status: 0, reason: "not_configured" });
    assert.strictEqual(fetchCalled, false, "no fetch when not configured");

    const env = { UPD_SIGNING_SERVICE_URL: "https://svc.example", UPD_SIGNING_SERVICE_TOKEN: "t".repeat(32) };

    globalThis.fetch = async () => ({ status: 201 });
    assert.deepStrictEqual(await putAdopterSalt(body, env), { ok: true, status: 201 });

    globalThis.fetch = async () => ({ status: 500 });
    const r500 = await putAdopterSalt(body, env);
    assert.deepStrictEqual(r500, { ok: false, status: 500, reason: "http_500" });

    globalThis.fetch = async () => { throw new Error("boom"); };
    const rnet = await putAdopterSalt(body, env);
    assert.strictEqual(rnet.ok, false);
    assert.strictEqual(rnet.reason, "network");
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("(h) welcomeEmailHtml never renders a salt block, even when a salt is passed", () => {
  const commitment = "sha256-salted:" + "a".repeat(64);
  const saltHex = "5a".repeat(16);
  const html = welcomeEmailHtml({ reference: "UPD-2026-0001", issueUrl: null, adopterCommitment: commitment, saltHex, commitmentRecipe: "UPD-ADOPTER-v1" });
  assert.ok(!html.includes("Your salt"), "no salt block");
  assert.ok(!html.includes(saltHex), "the salt is never rendered");
  assert.ok(!html.includes(commitment), "nor the commitment block");
});
