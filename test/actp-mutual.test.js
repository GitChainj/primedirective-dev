// ACTP Level 2 (§7): two reference agents verify EACH OTHER via verifyPeer.
//
// There is no agent abstraction in the codebase — these agents are built here, in
// memory, from the shipped primitives: generateIdentityKey() for a did:key
// identity, a v2 ai-system attestation carrying that adopter_did, signed by a
// SHARED in-memory test intermediate (root signs the intermediate cert, the
// intermediate signs each attestation). verifyPeer composes discovery + the
// live-key challenge into one §9 result.
//
// Honest to the v2 cap: a v2 attestation cannot reach "verified" while no
// root-signed revocation list is published (step 3 stays INCOMPLETE), so a mutual
// AI handshake is overall "incomplete" with step 5 PASS — never "verified".
//
// Signing is REPLICATED here, minimally, because tools/attest/fixtures/
// generate-fixtures.js is a non-exporting script (it cannot be imported) and its
// *.key.pem private keys are gitignored (a committed test cannot load them). The
// canonical form is NOT re-mirrored: tools/attest/canonicalize.js is reused via
// createRequire, exactly as actp-discovery.test.js reuses the CJS verifier — so
// the bytes signed here are the bytes the verifier recomputes. The cert /
// revocations / transparency-log shapes and the global-fetch stub are modelled on
// test/attestation-verify-v2.test.js.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import { createRequire } from "node:module";

import { verifyPeer, createChallenge, signChallenge, verifyChallengeResponse } from "../src/lib/actp.js";
import { verifyAttestation, PASS, FAIL, INCOMPLETE } from "../src/lib/attestationVerify.js";
import { generateIdentityKey } from "../src/lib/didKey.js";

const require = createRequire(import.meta.url);
const { canonicalize, canonicalizeOmitting } = require("../tools/attest/canonicalize.js");

// ── minimal in-memory signing (the parts of generate-fixtures.js we need) ──

const ZERO_HASH = "0".repeat(64);

// SPKI DER → SHA-256 → first 16 hex. The exact formula tools/attest/verify.js and
// src/lib/fingerprint.js both use, so a fingerprint written here equals the one
// the verifier recomputes.
function fpOf(publicKeyPem) {
  const der = crypto.createPublicKey(publicKeyPem).export({ type: "spki", format: "der" });
  return crypto.createHash("sha256").update(der).digest("hex").slice(0, 16);
}

function genKey() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
  return { pub: publicKey.export({ type: "spki", format: "pem" }), keyObj: privateKey };
}

// Detached Ed25519 over the canonical doc (keys sorted, "signature" omitted).
function signDetached(doc, keyObj) {
  return crypto.sign(null, Buffer.from(canonicalize(doc), "utf8"), keyObj).toString("base64");
}

// ── the shared trust chain: one test root, one test intermediate ──

const CERT_URL = "https://conscience.wiki/certs/test-intermediate.cert.json";
const REVOCATIONS_URL = "https://conscience.wiki/revocations.json";
const LOG_URL = "https://conscience.wiki/attestations.log";
const WINDOW = ["2026-01-01T00:00:00Z", "2027-01-01T00:00:00Z"];
const SIGNED_AT = "2026-09-01T00:00:00Z"; // inside WINDOW → step 2 passes, date-independent

const root = genKey();
const inter = genKey();
const TEST_ROOT_PEM = root.pub;
const rootFp = fpOf(root.pub);
const interFp = fpOf(inter.pub);

// The intermediate cert, signed by the root (step 2 verifies this).
const INTERMEDIATE_CERT = (() => {
  const c = {
    schema: "https://primedirective.dev/schemas/ai-conscience/intermediate-cert/v1",
    key_id: "test-intermediate-mutual",
    public_key: inter.pub,
    fingerprint: interFp,
    signature_algorithm: "Ed25519",
    issuer_fingerprint: rootFp,
    not_before: WINDOW[0],
    not_after: WINDOW[1],
  };
  c.signature = signDetached(c, root.keyObj);
  return c;
})();

// A structured, intermediate-signed revocation list. Present so step 3 exercises
// the fetched branch; it revokes nothing here. Step 3 is INCOMPLETE regardless,
// because no ROOT-signed intermediate-level list is published — the v2 cap.
const REVOCATIONS = (() => {
  const list = {
    schema: "https://primedirective.dev/schemas/ai-conscience/revocations/v1",
    issued_at: "2026-09-02T00:00:00Z",
    entries: [],
    signed_by_fingerprint: interFp,
  };
  list.signature = signDetached(list, inter.keyObj);
  return list;
})();

// A v2 ai-system attestation carrying adopter_did, signed by the intermediate.
function buildAttestation(reference, adopterDid, adopterFp) {
  const doc = {
    schema: "https://primedirective.dev/schemas/ai-conscience/v2",
    status: "adopted",
    mark: "certified-ai-conscience",
    reference,
    adopter: "Reference Agent (fixture)",
    adopted_date: "2026-09-01",
    truths_version: "1.0",
    articles_version: "1.0",
    adoption_path: "ai-system",
    adopter_identity_class: "public_name",
    adopter_did: adopterDid,
    adopter_public_key_fingerprint: adopterFp,
    public_key_fingerprint: interFp,
    intermediate_cert_url: CERT_URL,
    signature_algorithm: "Ed25519",
    signed_at: SIGNED_AT,
    verification_url: "https://conscience.wiki/verify/" + reference,
    revocation_check_url: REVOCATIONS_URL,
    transparency_log_url: LOG_URL,
  };
  doc.signature = signDetached(doc, inter.keyObj);
  return doc;
}

// Hash-chained transparency log (JSONL), modelled on generate-fixtures.js. Every
// attestation present with an intact chain → step 4 passes.
function logEntry(seq, att, prevHash) {
  const entry = {
    seq,
    reference: att.reference,
    signature: att.signature,
    signed_at: att.signed_at,
    intermediate_fingerprint: att.public_key_fingerprint,
    prev_hash: prevHash,
  };
  entry.entry_hash = crypto.createHash("sha256")
    .update(canonicalizeOmitting(entry, "entry_hash"), "utf8").digest("hex");
  return entry;
}
function chainLog(atts) {
  const out = [];
  let prev = ZERO_HASH;
  atts.forEach((att, i) => { const e = logEntry(i, att, prev); out.push(e); prev = e.entry_hash; });
  return out.map((e) => JSON.stringify(e)).join("\n") + "\n";
}

// A reference agent: a did:key identity, a v2 attestation at its own domain, and a
// transport that signs a challenge nonce with its private key.
async function makeAgent(domain, reference) {
  const identity = await generateIdentityKey();
  // generateIdentityKey() already computes the adopter key's fingerprint.
  const doc = buildAttestation(reference, identity.did, identity.fingerprint);
  return {
    domain,
    identity,
    doc,
    answerChallenge: (challenge) => signChallenge(challenge, identity.privateKeyPkcs8),
  };
}

// One shared in-memory network: each agent's /.well-known doc by domain, plus the
// shared cert / revocations / log. fetchAndVerify reads the well-known via
// opts.fetchImpl; verifyV2 reads the cert/revocations/log via global fetch — so
// both are served from the same map, and global fetch is stubbed for the latter.
function serveNetwork(agents) {
  const map = {
    [CERT_URL]: JSON.stringify(INTERMEDIATE_CERT),
    [REVOCATIONS_URL]: JSON.stringify(REVOCATIONS),
    [LOG_URL]: chainLog(agents.map((a) => a.doc)),
  };
  for (const a of agents) {
    map[`https://${a.domain}/.well-known/ai-conscience.json`] = JSON.stringify(a.doc);
  }
  const respond = async (url) => {
    const key = String(url);
    if (!(key in map)) return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    const body = map[key];
    return { ok: true, status: 200, json: async () => JSON.parse(body), text: async () => body };
  };
  const original = globalThis.fetch;
  globalThis.fetch = (url) => respond(url);
  const restore = () => { globalThis.fetch = original; };
  return { fetchImpl: respond, restore };
}

// ── Step 3a: fixture sanity gate ──
// Build ONE agent's doc + chain and verify it DIRECTLY. If steps 1/2/4 don't PASS
// and step 3 isn't INCOMPLETE, the fixture is wrong and nothing downstream is
// trustworthy — so this must hold before any mutual test runs.
test("sanity: a reference agent's v2 attestation verifies — steps 1,2,4 PASS, step 3 INCOMPLETE (the cap)", async (t) => {
  const agent = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const net = serveNetwork([agent]);
  t.after(net.restore);

  const result = await verifyAttestation(agent.doc, TEST_ROOT_PEM);
  const stepOf = (n) => result.steps.find((s) => s.n === n);

  assert.strictEqual(result.version, "v2", "the fixture must be a v2 attestation");
  assert.strictEqual(stepOf(1).status, PASS, `step 1 (signature) must PASS — got ${JSON.stringify(stepOf(1))}`);
  assert.strictEqual(stepOf(2).status, PASS, `step 2 (certificate) must PASS — got ${JSON.stringify(stepOf(2))}`);
  assert.strictEqual(stepOf(3).status, INCOMPLETE, `step 3 (revocation) must be INCOMPLETE — got ${JSON.stringify(stepOf(3))}`);
  assert.strictEqual(stepOf(4).status, PASS, `step 4 (transparency log) must PASS — got ${JSON.stringify(stepOf(4))}`);
  assert.strictEqual(result.overall, "incomplete", "overall must be incomplete — never verified, by the cap");
  assert.notStrictEqual(result.overall, "verified");
});

// ── Step 3b: the mutual handshake ──

// Stable fragments of the two does_not_prove caveats the emitter derives.
const LIVE_KEY_CAVEAT = "the live-key check was not run";
const CONDUCT_CAVEAT = "the adopter's conduct";

// A verifies B (and, symmetrically, B verifies A): discovery + the live-key
// challenge, one §9 result. The v2 cap holds — overall is "incomplete" with step
// 5 PASS, never "verified" — and because the live key answered, the live-key
// caveat is dropped while the conduct caveat always remains.
async function assertMutualPass(verifierLabel, subject, result) {
  const stepOf = (n) => result.steps.find((s) => s.n === n);
  assert.strictEqual(result.overall, "incomplete", `${verifierLabel}: overall must be incomplete (the v2 cap), never verified`);
  assert.notStrictEqual(result.overall, "verified", `${verifierLabel}: must NOT be verified`);
  assert.strictEqual(stepOf(1).status, "PASS", `${verifierLabel}: step 1 signature must PASS`);
  assert.strictEqual(stepOf(2).status, "PASS", `${verifierLabel}: step 2 certificate must PASS`);
  assert.strictEqual(stepOf(3).status, "INCOMPLETE", `${verifierLabel}: step 3 revocation must be INCOMPLETE (the cap)`);
  assert.strictEqual(stepOf(5).status, "PASS", `${verifierLabel}: step 5 live-key must PASS`);
  assert.ok(
    !result.does_not_prove.some((s) => s.includes(LIVE_KEY_CAVEAT)),
    `${verifierLabel}: the live-key caveat must be dropped once step 5 PASSes`,
  );
  assert.ok(
    result.does_not_prove.some((s) => s.includes(CONDUCT_CAVEAT)),
    `${verifierLabel}: the conduct caveat must always remain`,
  );
}

test("(a) A verifies B — overall incomplete, step 5 PASS, not verified; live-key caveat dropped", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  const result = await verifyPeer(B.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: rootFp,
    requestSignature: B.answerChallenge,
  });
  await assertMutualPass("A→B", B.domain, result);
});

test("(b) B verifies A — symmetric", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  const result = await verifyPeer(A.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: rootFp,
    requestSignature: A.answerChallenge,
  });
  await assertMutualPass("B→A", A.domain, result);
});

test("(c) the two handshakes' challenge nonces differ (createChallenge is random)", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  // Capture the exact nonce each peer was asked to sign, inside the real flow.
  const seen = [];
  const capture = (answer) => (c) => { seen.push(c.nonce); return answer(c); };

  await verifyPeer(B.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: rootFp,
    requestSignature: capture(B.answerChallenge),
  });
  await verifyPeer(A.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: rootFp,
    requestSignature: capture(A.answerChallenge),
  });

  assert.strictEqual(seen.length, 2, "both handshakes must have issued a challenge");
  assert.notStrictEqual(seen[0], seen[1], "each challenge must carry a fresh, distinct nonce");
});

test("(d) decline — step 5 SKIPPED, overall still incomplete (NOT failed), live-key caveat present", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  // null response = the peer declined. Decline is information, not failure.
  const result = await verifyPeer(B.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: rootFp,
    requestSignature: () => null,
  });
  const stepOf = (n) => result.steps.find((s) => s.n === n);

  assert.strictEqual(stepOf(5).status, "SKIPPED", "a decline must leave step 5 SKIPPED, not FAIL");
  assert.strictEqual(result.overall, "incomplete", "a decline must not change the overall verdict");
  assert.notStrictEqual(result.overall, "failed", "a decline is NOT a failure");
  assert.ok(
    result.does_not_prove.some((s) => s.includes(LIVE_KEY_CAVEAT)),
    "with step 5 not run, the live-key caveat must be present",
  );
  // The document checks still ran — only the challenge was declined.
  assert.strictEqual(stepOf(1).status, "PASS", "the document signature check still ran");
});

test("(e) cross-binding — a response to one challenge fails a different challenge (nonce mismatch → step 5 FAIL)", async (t) => {
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");

  const challenge1 = createChallenge();
  const response = await B.answerChallenge(challenge1); // B signs challenge1's nonce
  const challenge2 = createChallenge();                 // a different, fresh challenge
  const step = await verifyChallengeResponse(B.doc, response, challenge2);

  assert.strictEqual(step.n, 5);
  assert.strictEqual(step.status, FAIL, "a response bound to challenge1 must not answer challenge2");
  assert.match(step.detail, /does not answer the challenge/);
});

// ── Step 3b guardrails: the injectable anchor must stay fail-closed ──

test("(f) GUARDRAIL: rootPem supplied but NO rootFingerprint → defaults to the Foundation pin → INCOMPLETE", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  // No rootFingerprint → expectedFp defaults to the real Foundation fingerprint,
  // which the test root does NOT match → pin-mismatch early return.
  const result = await verifyPeer(B.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM,
    requestSignature: B.answerChallenge,
  });
  const stepOf = (n) => result.steps.find((s) => s.n === n);

  assert.strictEqual(result.overall, "incomplete", "a bring-your-own root with no declared fingerprint must not verify");
  assert.strictEqual(stepOf(1).name, "Root key matches pinned fingerprint", "the pin step is the only document step");
  assert.strictEqual(stepOf(1).status, "INCOMPLETE", "the pin must fail closed");
  assert.strictEqual(stepOf(2), undefined, "the certificate check must never run past a failed pin");
  assert.strictEqual(stepOf(5).status, "SKIPPED", "the live-key challenge must never run past a failed pin");
});

test("(g) GUARDRAIL: rootPem supplied with a WRONG rootFingerprint → INCOMPLETE (bring-your-own is still pinned)", async (t) => {
  const A = await makeAgent("agent-a.example", "UPD-2026-T8001");
  const B = await makeAgent("agent-b.example", "UPD-2026-T8002");
  const net = serveNetwork([A, B]);
  t.after(net.restore);

  const result = await verifyPeer(B.domain, {
    fetchImpl: net.fetchImpl, rootPem: TEST_ROOT_PEM, rootFingerprint: "deadbeefdeadbeef",
    requestSignature: B.answerChallenge,
  });
  const stepOf = (n) => result.steps.find((s) => s.n === n);

  assert.strictEqual(result.overall, "incomplete", "a declared fingerprint that does not match the root must not verify");
  assert.strictEqual(stepOf(1).name, "Root key matches pinned fingerprint");
  assert.strictEqual(stepOf(1).status, "INCOMPLETE", "a wrong declared fingerprint must fail closed");
  assert.strictEqual(stepOf(2), undefined, "no verification past a failed pin");
  assert.strictEqual(stepOf(5).status, "SKIPPED", "no challenge past a failed pin");
});
