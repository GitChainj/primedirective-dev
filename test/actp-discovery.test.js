// ACTP discovery by domain, and emitter parity across the two implementations.
//
// src/lib/actp.js (browser/ESM) and tools/attest/verify.js (CLI/CJS) each turn a
// verification into an ACTP verification-result/v1 document. The CJS one is a
// hand-kept mirror of the ESM one, so this test holds them together: it
// validates both against the single published schema, and asserts they produce
// the SAME document for the same input (ignoring the wall-clock checked_at).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

import { discoverAttestation } from "../src/lib/actp.js";
import { toVerificationResult, PASS, FAIL, INCOMPLETE } from "../src/lib/attestationVerify.js";

const require = createRequire(import.meta.url);
const cli = require("../tools/attest/verify.js");

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const SCHEMA = JSON.parse(read("public", "schemas", "actp", "verification-result", "v1.json"));
const ROOT_PEM = read("public", ".well-known", "ai-conscience-root.pem");
// The Foundation's first attestation (UPD-2026-0001, v1, retired root), kept
// unchanged at its archive address since UPD-2026-0008 became the live one.
const FOUNDATION_DOC = JSON.parse(read("public", ".well-known", "archive", "ai-conscience-UPD-2026-0001-v1.json"));
const WELL_KNOWN = "/.well-known/ai-conscience.json";

// ── dependency-free schema validator (same subset as the emitter test) ──
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;
function validate(obj, schema, where = "$") {
  const errs = [];
  const typeOf = (v) => (Array.isArray(v) ? "array" : v === null ? "null" : typeof v);
  if (schema.const !== undefined && obj !== schema.const) errs.push(`${where}: expected const ${JSON.stringify(schema.const)}`);
  if (schema.enum && !schema.enum.includes(obj)) errs.push(`${where}: ${JSON.stringify(obj)} not in enum`);
  if (schema.type) {
    const t = typeOf(obj);
    const ok = schema.type === "integer" ? t === "number" && Number.isInteger(obj) : t === schema.type;
    if (!ok) errs.push(`${where}: expected type ${schema.type}, got ${t}`);
  }
  if (schema.format === "date-time" && typeof obj === "string" && !DATE_TIME.test(obj)) errs.push(`${where}: not a date-time`);
  if (schema.type === "object" && obj && typeof obj === "object" && !Array.isArray(obj)) {
    for (const r of schema.required || []) if (!(r in obj)) errs.push(`${where}: missing required "${r}"`);
    if (schema.additionalProperties === false) {
      for (const k of Object.keys(obj)) if (!(schema.properties && k in schema.properties)) errs.push(`${where}: unexpected property "${k}"`);
    }
    for (const [k, sub] of Object.entries(schema.properties || {})) {
      if (k in obj) errs.push(...validate(obj[k], sub, `${where}.${k}`));
    }
  }
  if (schema.type === "array" && Array.isArray(obj) && schema.items) {
    obj.forEach((item, i) => errs.push(...validate(item, schema.items, `${where}[${i}]`)));
  }
  return errs;
}
const assertValid = (obj) => {
  const errs = validate(obj, SCHEMA);
  assert.deepStrictEqual(errs, [], `schema violations:\n${errs.join("\n")}`);
};

// A fetchImpl serving a fixed url -> fixture map. A missing url is a 404.
function fetcher(map) {
  return async (url) => {
    const entry = map[url];
    if (entry === undefined) return { ok: false, status: 404, json: async () => ({}), text: async () => "" };
    if (entry.throws) throw new Error("network");
    const status = entry.status || 200;
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => (typeof entry.body === "string" ? JSON.parse(entry.body) : entry.body),
      text: async () => (typeof entry.body === "string" ? entry.body : JSON.stringify(entry.body)),
    };
  };
}
const stripTime = (r) => { const c = { ...r }; delete c.checked_at; return c; };

// ── (2) emitter parity: ESM toVerificationResult === CJS toActpResult ──
test("the two emitters agree on every internal shape (checked_at aside)", () => {
  const names = {
    1: "Attestation signature valid against the intermediate key",
    2: "Intermediate certificate valid against the published root",
    3: "Neither the attestation nor its intermediate is revoked",
    4: "Recorded in the transparency log, chain intact",
  };
  const S = (statuses) => Object.entries(statuses).map(([n, status]) => ({ n: Number(n), name: names[n], status }));
  const cases = [
    { version: "v2", overall: "verified", steps: S({ 1: PASS, 2: PASS, 3: PASS, 4: PASS }) },
    { version: "v2", overall: "incomplete", steps: S({ 1: PASS, 2: PASS, 3: INCOMPLETE, 4: INCOMPLETE }) },
    { version: "v2", overall: "failed", steps: S({ 1: FAIL }) },
    { version: "v1", overall: "verified", steps: [{ n: 1, name: "Signature valid against the Foundation root key", status: PASS }] },
    { overall: "not_found", steps: [] },
  ];
  const named = { subject: "example.com", reference: "UPD-2026-0001", adopter: "Someone" };
  const committed = { subject: "example.com", reference: "UPD-2026-0001", adopter_commitment: "sha256-salted:" + "a".repeat(64) };
  for (const internal of cases) {
    for (const opts of [named, committed]) {
      const esm = toVerificationResult(internal, opts);
      const cjs = cli.toActpResult(internal, opts);
      assertValid(esm);  // commitment-only results must validate against v1.json too
      assertValid(cjs);
      assert.deepStrictEqual(stripTime(cjs), stripTime(esm), `mismatch for overall=${internal.overall}`);
      if (opts === committed) {
        assert.strictEqual(esm.adopter_commitment, committed.adopter_commitment);
        assert.strictEqual(esm.adopter, undefined, "no cleartext name when commitment-only");
      } else {
        assert.strictEqual(esm.adopter, "Someone");
        assert.strictEqual(esm.adopter_commitment, undefined, "commitment absent on a named result");
      }
    }
  }
});

// ── discoverAttestation (ESM) over injected fixtures ──
test("a missing attestation is not_found, never an error", async () => {
  const r = await discoverAttestation("example.com", { fetchImpl: fetcher({}), rootPem: ROOT_PEM });
  assertValid(r);
  assert.strictEqual(r.overall, "not_found");
  assert.strictEqual(r.subject, "example.com");
});

test("an unreachable host is incomplete, never failed", async () => {
  const url = `https://example.com${WELL_KNOWN}`;
  const r = await discoverAttestation("example.com", { fetchImpl: fetcher({ [url]: { throws: true } }), rootPem: ROOT_PEM });
  assertValid(r);
  assert.strictEqual(r.overall, "incomplete");
});

test("an unknown schema is incomplete, not verified", async () => {
  const url = `https://example.com${WELL_KNOWN}`;
  const r = await discoverAttestation("example.com", {
    fetchImpl: fetcher({ [url]: { body: { schema: "https://example.com/not-ours" } } }),
    rootPem: ROOT_PEM,
  });
  assertValid(r);
  assert.strictEqual(r.overall, "incomplete");
});

test("a root key that fails the pin is reported INCOMPLETE, not verified", async () => {
  const url = `https://example.com${WELL_KNOWN}`;
  const wrongRoot = crypto.generateKeyPairSync("ed25519").publicKey.export({ type: "spki", format: "pem" });
  const r = await discoverAttestation("example.com", {
    fetchImpl: fetcher({ [url]: { body: FOUNDATION_DOC } }),
    rootPem: wrongRoot,
  });
  assertValid(r);
  assert.strictEqual(r.overall, "incomplete");
  assert.ok(
    r.steps.some((s) => s.name === "Root key matches pinned fingerprint" && s.status === "INCOMPLETE"),
    "the pin failure must surface as an INCOMPLETE step, never a PASS",
  );
});

// ── the v1 attestation for UPD-2026-0001 verifies against the retired root it
//    was signed with, and both paths agree ──
// The document is a frozen historical record, signed directly by the
// Foundation's FIRST root (e06538b29c5044e3), retired at the key ceremony on
// 14 December 2026 and kept as tools/seal/public_ed25519.pem. Checking it means
// naming that root and its fingerprint (the bring-your-own-anchor seam); the
// published root is the new one, so the default pin no longer applies to it.
const RETIRED_ROOT_PEM = read("tools", "seal", "public_ed25519.pem");
const RETIRED_ROOT_FINGERPRINT = "e06538b29c5044e3";
test("the v1 attestation for UPD-2026-0001 verifies against the retired root, and ESM and CLI produce the same document", async () => {
  assert.strictEqual(FOUNDATION_DOC.reference, "UPD-2026-0001");
  const url = `https://example.com${WELL_KNOWN}`;
  const map = { [url]: { body: FOUNDATION_DOC } };
  const anchor = { rootPem: RETIRED_ROOT_PEM, rootFingerprint: RETIRED_ROOT_FINGERPRINT };
  const esm = await discoverAttestation("example.com", { fetchImpl: fetcher(map), ...anchor });
  const cjs = await cli.discoverByDomain("example.com", { fetchImpl: fetcher(map), ...anchor });

  assertValid(esm);
  assertValid(cjs);
  assert.strictEqual(esm.overall, "verified", "the v1 attestation for UPD-2026-0001 must verify against the retired root");
  assert.deepStrictEqual(stripTime(cjs), stripTime(esm), "ESM and CLI must emit the same ACTP document");
});

// ── step 3 parity over a v2 chain: the CLI's domain mode reads the root-signed
//    intermediate revocation list exactly as the library does ──
// The library's inner fetches use globalThis.fetch and the CLI's use fetchImpl,
// so both are served the same fixture map; no network is touched.
const FIX = (f) => read("tools", "attest", "fixtures", f);
const TEST_ROOT_PEM = FIX("test-root.pub.pem");
const TEST_ROOT_FINGERPRINT = crypto.createHash("sha256")
  .update(crypto.createPublicKey(TEST_ROOT_PEM).export({ type: "spki", format: "der" })).digest("hex").slice(0, 16);
const ROOT_REVOCATIONS_URL = "https://conscience.wiki/.well-known/ai-conscience-root-revocations.json";
const V2_PUBLISHED = {
  [`https://example.com${WELL_KNOWN}`]: { body: FIX("valid.json") },
  "https://conscience.wiki/certs/test-intermediate.cert.json": { body: FIX("test-intermediate.cert.json") },
  "https://conscience.wiki/revocations.json": { body: FIX("revocations.json") },
  "https://conscience.wiki/attestations.log": { body: FIX("attestations.log") },
};
async function bothOver(map, t) {
  const original = globalThis.fetch;
  globalThis.fetch = fetcher(map);
  t.after(() => { globalThis.fetch = original; });
  const anchor = { rootPem: TEST_ROOT_PEM, rootFingerprint: TEST_ROOT_FINGERPRINT };
  const esm = await discoverAttestation("example.com", { fetchImpl: fetcher(map), ...anchor });
  const cjs = await cli.discoverByDomain("example.com", { fetchImpl: fetcher(map), ...anchor });
  assertValid(esm);
  assertValid(cjs);
  assert.deepStrictEqual(stripTime(cjs), stripTime(esm), "ESM and CLI must emit the same ACTP document");
  return { esm, cjs };
}
const step3 = (r) => r.steps.find((s) => s.name === "Neither the attestation nor its intermediate is revoked");

test("with the root-signed list published, the CLI's domain mode PASSes step 3 and verifies, as the library does", async (t) => {
  const { cjs } = await bothOver({ ...V2_PUBLISHED, [ROOT_REVOCATIONS_URL]: { body: FIX("root-revocations.json") } }, t);
  assert.strictEqual(step3(cjs).status, "PASS", JSON.stringify(step3(cjs)));
  assert.strictEqual(cjs.overall, "verified");
});

test("without the root-signed list, the CLI's domain mode keeps step 3 INCOMPLETE, as the library does", async (t) => {
  const { cjs } = await bothOver(V2_PUBLISHED, t);
  assert.strictEqual(step3(cjs).status, "INCOMPLETE");
  assert.match(step3(cjs).detail, /root-signed list of revoked intermediates is not published/);
  assert.strictEqual(cjs.overall, "incomplete");
});
