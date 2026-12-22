// Step 3 — revocation — in the browser verifier, branch by branch.
//
// Confirming an attestation is not revoked needs TWO lists: the attestation-level
// list the document names, and the intermediate-level list signed by the ROOT,
// read from one fixed Foundation address (ROOT_REVOCATIONS_URL) — an intermediate
// is never trusted to report its own revocation. Step 3 PASSes only when both are
// fetched, both verify, and neither lists this attestation or its intermediate;
// only then can a v2 attestation reach "verified". Every other branch is
// INCOMPLETE (an input cannot be fetched) or FAIL (an input is wrong), so the
// verdict can only be weaker than the truth, never stronger.
//
// The committed fixtures cover the attestation-level list; their root private
// key is not committed, so the root-list branches run against a throwaway chain
// built here, signed over the same canonical form the verifier recomputes.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  verifyAttestation,
  versionOf,
  ROOT_REVOCATIONS_URL,
  PASS,
  FAIL,
  INCOMPLETE,
} from "../src/lib/attestationVerify.js";
import { canonicalize, canonicalizeOmitting } from "../src/lib/canonicalize.js";

const REPO = path.resolve(import.meta.dirname, "..");
const FIX = (f) => path.join(REPO, "tools", "attest", "fixtures", f);
const readFix = (f) => fs.readFileSync(FIX(f), "utf8");
const jsonFix = (f) => JSON.parse(readFix(f));

const TEST_ROOT_PEM = readFix("test-root.pub.pem");

// The fixture attestations name conscience.wiki URLs that are not published.
// Serving them from the local fixtures exercises the FETCHED branches — the
// branches where step 3 could plausibly have returned PASS and does not.
function stubFetch(map) {
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const key = String(url);
    if (!(key in map)) return { ok: false, status: 404 };
    const body = map[key];
    return {
      ok: true,
      status: 200,
      text: async () => body,
      json: async () => JSON.parse(body),
    };
  };
  return () => { globalThis.fetch = original; };
}

const PUBLISHED = {
  "https://conscience.wiki/certs/test-intermediate.cert.json": readFix("test-intermediate.cert.json"),
  "https://conscience.wiki/certs/test-intermediate2.cert.json": readFix("test-intermediate2.cert.json"),
  "https://conscience.wiki/revocations.json": readFix("revocations.json"),
  "https://conscience.wiki/attestations.log": readFix("attestations.log"),
};

const stepOf = (result, n) => result.steps.find((s) => s.n === n);

// ── The committed fixtures: the attestation-level list, root list absent ──

test("the root list's address is the fixed Foundation path on the attestation host", () => {
  assert.strictEqual(ROOT_REVOCATIONS_URL, "https://conscience.wiki/.well-known/ai-conscience-root-revocations.json");
  // No document nominates it: the v2 schema has no field for it.
  const schema = fs.readFileSync(path.join(REPO, "public", "schemas", "ai-conscience", "v2.json"), "utf8");
  assert.ok(!/root_revocation/.test(schema));
});

test("root list not published: step 3 is INCOMPLETE, never PASS, and the verdict is not verified", async (t) => {
  const restore = stubFetch(PUBLISHED);
  t.after(restore);
  const result = await verifyAttestation(jsonFix("valid.json"), TEST_ROOT_PEM);
  assert.strictEqual(result.version, "v2");
  const three = stepOf(result, 3);
  assert.strictEqual(three.status, INCOMPLETE);
  assert.match(three.detail, /root-signed list of revoked intermediates is not published/);
  // Only step 3 is held back: the others can pass.
  assert.strictEqual(stepOf(result, 1).status, PASS);
  assert.strictEqual(stepOf(result, 2).status, PASS);
  assert.strictEqual(stepOf(result, 4).status, PASS);
  assert.strictEqual(result.overall, "incomplete");
});

test("an attestation on the attestation-level list FAILs whether or not the root list is published", async () => {
  const withRoot = { ...PUBLISHED, [ROOT_REVOCATIONS_URL]: readFix("root-revocations.json") };
  for (const map of [PUBLISHED, withRoot]) {
    const restore = stubFetch(map);
    const result = await verifyAttestation(jsonFix("revoked.json"), TEST_ROOT_PEM);
    restore();
    assert.strictEqual(stepOf(result, 3).status, FAIL);
    assert.match(stepOf(result, 3).detail, /UPD-2026-T9003 appears on the revocation list/);
    assert.strictEqual(result.overall, "failed");
  }
});

test("attestation-level list not published: INCOMPLETE", async (t) => {
  const restore = stubFetch({});
  t.after(restore);
  const result = await verifyAttestation(jsonFix("valid.json"), TEST_ROOT_PEM);
  assert.strictEqual(stepOf(result, 3).status, INCOMPLETE);
  assert.match(stepOf(result, 3).detail, /revocation list this attestation names is not published/);
  assert.notStrictEqual(result.overall, "verified");
});

test("with the committed root list (signed by the test root, revoking a DIFFERENT intermediate), a clean attestation PASSes step 3", async (t) => {
  const restore = stubFetch({ ...PUBLISHED, [ROOT_REVOCATIONS_URL]: readFix("root-revocations.json") });
  t.after(restore);
  const result = await verifyAttestation(jsonFix("valid.json"), TEST_ROOT_PEM);
  assert.strictEqual(stepOf(result, 3).status, PASS, JSON.stringify(stepOf(result, 3)));
  assert.strictEqual(result.overall, "verified", "all four inputs published and clean: verified");
});

// ── A throwaway chain, for the root-list branches ──

const b64 = (buf) => Buffer.from(buf).toString("base64");
const pemOf = (key) => key.export({ type: "spki", format: "pem" });
const fp = (pem) => crypto.createHash("sha256")
  .update(crypto.createPublicKey(pem).export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
const signed = (doc, privateKey) => ({ ...doc, signature: b64(crypto.sign(null, Buffer.from(canonicalize(doc), "utf8"), privateKey)) });
const sha256 = (s) => crypto.createHash("sha256").update(s, "utf8").digest("hex");

function chain() {
  const root = crypto.generateKeyPairSync("ed25519");
  const inter = crypto.generateKeyPairSync("ed25519");
  const rootPem = pemOf(root.publicKey);
  const interPem = pemOf(inter.publicKey);
  const year = 365 * 24 * 3600 * 1000;
  const base = "https://conscience.wiki";
  const cert = signed({
    schema: "https://primedirective.dev/schemas/ai-conscience/intermediate-cert/v1",
    key_id: "verify-v2-test", public_key: interPem, fingerprint: fp(interPem), signature_algorithm: "Ed25519",
    issuer_fingerprint: fp(rootPem),
    not_before: new Date(Date.now() - year).toISOString(), not_after: new Date(Date.now() + year).toISOString(),
  }, root.privateKey);
  const doc = signed({
    schema: "https://primedirective.dev/schemas/ai-conscience/v2",
    reference: "UPD-2026-T9501", status: "adopted", adoption_path: "person",
    signed_at: new Date().toISOString(), public_key_fingerprint: cert.fingerprint, signature_algorithm: "Ed25519",
    intermediate_cert_url: `${base}/.well-known/ai-conscience-intermediate.cert.json`,
    revocation_check_url: `${base}/revocations.json`,
    transparency_log_url: `${base}/attestations.log`,
  }, inter.privateKey);
  const attList = signed({
    schema: "https://primedirective.dev/schemas/ai-conscience/revocations/v1",
    issued_at: new Date().toISOString(), entries: [], signed_by_fingerprint: cert.fingerprint,
  }, inter.privateKey);
  const entry = { seq: 1, reference: doc.reference, signature: doc.signature, prev_hash: "0".repeat(64) };
  entry.entry_hash = sha256(canonicalizeOmitting(entry, "entry_hash"));
  const rootList = (entries, key = root.privateKey, by = fp(rootPem)) => signed({
    schema: "https://primedirective.dev/schemas/ai-conscience/revocations/v1",
    issued_at: new Date().toISOString(), entries, signed_by_fingerprint: by,
  }, key);
  const network = (rootListDoc) => ({
    [doc.intermediate_cert_url]: JSON.stringify(cert),
    [doc.revocation_check_url]: JSON.stringify(attList),
    [doc.transparency_log_url]: JSON.stringify(entry) + "\n",
    ...(rootListDoc ? { [ROOT_REVOCATIONS_URL]: JSON.stringify(rootListDoc) } : {}),
  });
  return { root, inter, rootPem, cert, doc, rootList, network };
}

async function verifyOn(c, rootListDoc) {
  const restore = stubFetch(c.network(rootListDoc));
  try { return await verifyAttestation(c.doc, c.rootPem); } finally { restore(); }
}

test("[chain] every input published and clean: step 3 PASSes and the attestation is verified", async () => {
  const c = chain();
  const result = await verifyOn(c, c.rootList([]));
  assert.deepStrictEqual(result.steps.map((s) => s.status), [PASS, PASS, PASS, PASS], JSON.stringify(result.steps));
  assert.strictEqual(result.overall, "verified");
});

test("[chain] the root list revokes this attestation's intermediate: FAIL", async () => {
  const c = chain();
  const result = await verifyOn(c, c.rootList([{ id: c.cert.fingerprint, kind: "intermediate", revoked_at: new Date().toISOString() }]));
  assert.strictEqual(stepOf(result, 3).status, FAIL);
  assert.match(stepOf(result, 3).detail, new RegExp(`intermediate ${c.cert.fingerprint} .* has been revoked`));
  assert.strictEqual(result.overall, "failed");
});

test("[chain] a root list signed by the intermediate is never trusted: FAIL", async () => {
  const c = chain();
  const result = await verifyOn(c, c.rootList([], c.inter.privateKey, c.cert.fingerprint));
  assert.strictEqual(stepOf(result, 3).status, FAIL);
  assert.match(stepOf(result, 3).detail, /not by the published root/);
});

test("[chain] a root list whose signature does not verify: FAIL", async () => {
  const c = chain();
  const tampered = { ...c.rootList([]), entries: [{ id: "0000000000000000", kind: "intermediate", revoked_at: "2026-01-01T00:00:00Z" }] };
  const result = await verifyOn(c, tampered);
  assert.strictEqual(stepOf(result, 3).status, FAIL);
  assert.match(stepOf(result, 3).detail, /signature does not verify against the published root/);
});

test("[chain] root list not published: INCOMPLETE, and not verified", async () => {
  const c = chain();
  const result = await verifyOn(c, null);
  assert.strictEqual(stepOf(result, 3).status, INCOMPLETE);
  assert.strictEqual(result.overall, "incomplete");
});

test("v1 is unaffected: it reaches verified, with no certificate and no lists", async () => {
  // v1 is signed directly by the root — no intermediate, no revocation list, no
  // transparency log — so its verdict is a plain signature check and the cap
  // above does not touch it. Uses the v1 attestation for UPD-2026-0001 and the
  // root it was signed with: the Foundation's FIRST root (e06538b29c5044e3),
  // retired at the key ceremony on 14 December 2026 and kept as
  // tools/seal/public_ed25519.pem.
  const doc = JSON.parse(fs.readFileSync(path.join(REPO, "public", ".well-known", "archive", "ai-conscience-UPD-2026-0001-v1.json"), "utf8"));
  const rootPem = fs.readFileSync(path.join(REPO, "tools", "seal", "public_ed25519.pem"), "utf8");
  assert.strictEqual(versionOf(doc), "v1", "the archived artefact is the v1 attestation");

  const result = await verifyAttestation(doc, rootPem);
  assert.strictEqual(result.version, "v1");
  assert.strictEqual(result.overall, "verified", "v1 must still be able to reach verified");
  assert.strictEqual(result.steps.length, 1, "v1 is one step: the root signature");
  assert.strictEqual(result.steps[0].status, PASS);
});
