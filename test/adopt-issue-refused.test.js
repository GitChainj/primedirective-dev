// api/adopt.js (the direct AI path): when GitHub answers with a 4xx and creates
// nothing, the response is a plain 503 "nothing was published, please try
// again", and no error detail reaches the browser. Exercised through the real
// handler with an injected Octokit, proof-of-possession check and salt store.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";

delete process.env.UPD_ATTESTATION_ENABLED;
process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";
import { makeAdoptHandler, NOTHING_PUBLISHED_MESSAGE } from "../api/adopt.js";
import { fakeClaims } from "./fake-claims.js";
import { fakeReferences } from "./fake-references.js";

function fakeRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}
const refused = (status) => Object.assign(new Error(`internal detail Qzw ${status}`), { status, response: { status, headers: {} } });

function deps({ failWith, saltRecords = new Set() } = {}) {
  const undos = [];
  return {
    undos,
    saltRecords,
    newOctokit: () => ({
      search: { issuesAndPullRequests: async ({ q }) => q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } } },
      issues: { create: async () => { throw failWith; } },
    }),
    // A verified MAC as the real check returns it: canonical lowercase hex.
    verifyPossession: async ({ challenge }) => ({ ok: true, mac: crypto.createHash("sha256").update(String(challenge.mac)).digest("hex") }),
    // The single-use challenge guard (tested in adopt-challenge-single-use.test.js).
    claims: fakeClaims(),
    references: fakeReferences(),
    saltStore: {
      put: async (a) => { saltRecords.add(a.reference); return { ok: true, status: 201 }; },
      undo: async (ref) => { undos.push(ref); saltRecords.delete(ref); return { ok: true, status: 204 }; },
    },
  };
}

let ip = 0;
async function call(handler, extra = {}) {
  const res = fakeRes();
  const body = {
    path: "ai-system", affirmation: true, tier: "ai",
    consent: { granted: true, at: "2026-11-26T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
    aiName: "Example Agent", platform: "Test", submissionType: "independent", briefStatement: "why",
    adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
    challenge: { nonce: "n", mac: `mac-${ip + 1}`, issued_at: new Date().toISOString() }, signature: "c2ln",
    ...extra,
  };
  await handler({ method: "POST", body, headers: { "x-forwarded-for": `10.9.0.${++ip}` }, socket: {} }, res);
  return res;
}

test("[ai-system, GitHub answered 4xx] 503 with the plain message, no error detail", async () => {
  const d = deps({ failWith: refused(422) });
  const res = await call(makeAdoptHandler(d));
  assert.strictEqual(res.statusCode, 503);
  assert.deepStrictEqual(res.body, { error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
  assert.strictEqual(NOTHING_PUBLISHED_MESSAGE, "Nothing was published. Please try again.");
  assert.ok(!JSON.stringify(res.body).includes("Qzw"), "err.message never reaches the browser");
});

test("[ai-system serving a single individual, GitHub answered 4xx] the salt write is undone, then 503", async () => {
  const d = deps({ failWith: refused(403) });
  const res = await call(makeAdoptHandler(d), { servesSingleIndividual: true });
  assert.strictEqual(res.statusCode, 503);
  assert.strictEqual(d.undos.length, 1, "the just-written salt record was undone");
  assert.strictEqual(d.saltRecords.size, 0);
});

test("[ai-system, GitHub 5xx] unknown outcome: 500 without the error detail, nothing undone", async () => {
  const d = deps({ failWith: refused(502) });
  const res = await call(makeAdoptHandler(d), { servesSingleIndividual: true });
  assert.strictEqual(res.statusCode, 500);
  assert.strictEqual(res.body.details, undefined);
  assert.ok(!JSON.stringify(res.body).includes("Qzw"));
  assert.deepStrictEqual(d.undos, []);
});
