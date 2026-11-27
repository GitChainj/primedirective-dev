// R5 step 1: pre-adoption proof-of-possession.
//
// An adopter proves control of the private key behind its did:key before an
// adoption is accepted. These tests exercise the verify helper directly and the
// endpoint's fail-closed 503, reusing the in-memory key helpers that the actp
// tests use (generateIdentityKey + signChallenge).
//
// NOTE: enforcement in POST /api/adopt is NOT part of this step, so nothing here
// touches adopt.js — the rest of the suite is unaffected.

import test from "node:test";
import assert from "node:assert";

import handler, { mintAdoptChallenge, verifyAdoptionPossession } from "../api/adopt-challenge.js";
import { signChallenge } from "../src/lib/actp.js";
import { generateIdentityKey } from "../src/lib/didKey.js";

process.env.VERIFY_CHALLENGE_SECRET = process.env.VERIFY_CHALLENGE_SECRET || "test-challenge-secret-0000000000";

const TTL_MS = 5 * 60 * 1000;

// Sign a challenge's nonce the way an adopter would — reuses signChallenge, which
// signs challenge.nonce and returns the base64 signature.
const sign = async (challenge, privateKeyPkcs8) =>
  (await signChallenge(challenge, privateKeyPkcs8)).signature;

function fakeRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

test("(a) a correctly signed challenge verifies", async () => {
  const id = await generateIdentityKey();
  const challenge = mintAdoptChallenge(id.did);
  const signature = await sign(challenge, id.privateKeyPkcs8);
  const r = await verifyAdoptionPossession({ challenge, signature, did: id.did });
  // mac: the server-recomputed MAC as canonical lowercase hex — the same bytes as
  // the minted (base64url) mac. The single-use claim is keyed on this, never on
  // the client's spelling.
  const mintedHex = Buffer.from(challenge.mac.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("hex");
  assert.deepStrictEqual(r, { ok: true, did: id.did, mac: mintedHex });
  assert.match(r.mac, /^[0-9a-f]{64}$/);
});

test("(b) a tampered MAC fails", async () => {
  const id = await generateIdentityKey();
  const challenge = mintAdoptChallenge(id.did);
  const signature = await sign(challenge, id.privateKeyPkcs8);
  // Flip the FIRST mac character (changes a significant byte, unlike the last
  // char whose low bits are padding).
  const first = challenge.mac[0] === "A" ? "B" : "A";
  const tampered = { ...challenge, mac: first + challenge.mac.slice(1) };
  const r = await verifyAdoptionPossession({ challenge: tampered, signature, did: id.did });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, "mac_mismatch");
});

test("(c) an expired challenge fails even with a valid signature", async () => {
  const id = await generateIdentityKey();
  const challenge = mintAdoptChallenge(id.did);
  const signature = await sign(challenge, id.privateKeyPkcs8);
  const r = await verifyAdoptionPossession({ challenge, signature, did: id.did }, Date.now() + TTL_MS + 1000);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, "expired");
});

test("(d) a response bound to one challenge fails a different fresh challenge (nonce mismatch)", async () => {
  const id = await generateIdentityKey();
  const challengeA = mintAdoptChallenge(id.did);
  const signatureA = await sign(challengeA, id.privateKeyPkcs8);
  const challengeB = mintAdoptChallenge(id.did); // fresh nonce, its own valid mac
  assert.notStrictEqual(challengeA.nonce, challengeB.nonce);
  const r = await verifyAdoptionPossession({ challenge: challengeB, signature: signatureA, did: id.did });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, "bad_signature"); // signature is over A's nonce, not B's
});

test("(e) a signature by a different key fails", async () => {
  const idA = await generateIdentityKey();
  const idB = await generateIdentityKey();
  const challenge = mintAdoptChallenge(idA.did);                 // challenge bound to A
  const signatureB = await sign(challenge, idB.privateKeyPkcs8); // signed by B's key
  const r = await verifyAdoptionPossession({ challenge, signature: signatureB, did: idA.did });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, "bad_signature");
});

test("(f) the endpoint fails closed with 503 when no secret is configured", async () => {
  const savedV = process.env.VERIFY_CHALLENGE_SECRET;
  const savedA = process.env.ADOPT_TOKEN_SECRET;
  delete process.env.VERIFY_CHALLENGE_SECRET;
  delete process.env.ADOPT_TOKEN_SECRET;
  try {
    const id = await generateIdentityKey();
    const res = fakeRes();
    await handler(
      { method: "GET", query: { did: id.did }, headers: { "x-forwarded-for": "10.9.0.1" }, socket: {} },
      res,
    );
    assert.strictEqual(res.statusCode, 503);
    assert.match(res.body.error, /not configured/);
  } finally {
    if (savedV !== undefined) process.env.VERIFY_CHALLENGE_SECRET = savedV;
    if (savedA !== undefined) process.env.ADOPT_TOKEN_SECRET = savedA;
  }
});
