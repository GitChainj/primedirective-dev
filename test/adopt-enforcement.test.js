// R5 step 3: POST /api/adopt enforces proof-of-possession on the ai-system path
// BEFORE any public record is created.
//
// Exercised through the real handler with a fake req/res. Both rejection paths
// return before createAdoptionIssue — the handler constructs `new Octokit()`
// only after the proof passes, and it has no seam — so no GitHub call is reached
// and nothing is recorded. The happy path (a valid signature → 200) is NOT
// tested here for that same reason; it is covered at the unit level by
// adopt-possession.test.js (verifyAdoptionPossession).

import test from "node:test";
import assert from "node:assert";

// The challenge secret must be present before the handler verifies a proof.
process.env.VERIFY_CHALLENGE_SECRET = process.env.VERIFY_CHALLENGE_SECRET || "test-challenge-secret-0000000000";

import handler from "../api/adopt.js";
import { mintAdoptChallenge } from "../api/adopt-challenge.js";
import { generateIdentityKey } from "../src/lib/didKey.js";

function fakeRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

// A complete, valid ai-system body minus the proof; each test supplies the proof
// fields (or omits them). Distinct source IPs keep the rate limiter out of the way.
let ip = 0;
const call = async (bodyExtra) => {
  const res = fakeRes();
  const body = {
    path: "ai-system",
    affirmation: true,
    tier: "ai",
    consent: { granted: true, at: "2026-10-31T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.2" },
    aiName: "Example Agent",
    platform: "OpenAI gpt-4o",
    submissionType: "independent",
    briefStatement: "why I adopt",
    ...bodyExtra,
  };
  await handler({ method: "POST", body, headers: { "x-forwarded-for": `10.5.0.${++ip}` }, socket: {} }, res);
  return res;
};

test("(a) a missing challenge is refused by validate() before any record — 400", async () => {
  const id = await generateIdentityKey();
  const res = await call({ adopterDid: id.did }); // no challenge / signature
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.body.error, "Proof-of-possession challenge is required");
});

test("(b) a valid challenge with a garbage signature fails the crypto gate — 400, nothing recorded", async () => {
  const id = await generateIdentityKey();
  const challenge = mintAdoptChallenge(id.did);
  const res = await call({ adopterDid: id.did, challenge, signature: "Z2FyYmFnZQ==" }); // base64, but not a real signature
  assert.strictEqual(res.statusCode, 400);
  assert.strictEqual(res.body.error, "Proof of key possession failed.");
  assert.ok(res.body.reason, "the failure reason travels in a separate field, keeping the client-facing error stable");
});
