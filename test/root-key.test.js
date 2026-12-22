// The Foundation root made at the key ceremony (14 December 2026), as published:
// the .pem and its descriptor, both verifier pins, the certificate of
// intermediate #1 it signed, and the root-signed list of revoked intermediates.
// Each published file is pinned to the hash checked against the signing host or
// the vault, so a changed byte fails here. The FIRST root (e06538b29c5044e3) is
// retired, never deleted: it stays as tools/seal/public_ed25519.pem so what it
// signed can still be checked, and its key appears nowhere served.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";

import { ROOT_FINGERPRINT as ESM_PIN } from "../src/lib/actp.js";

const require = createRequire(import.meta.url);
const cli = require("../tools/attest/verify.js");

const REPO = path.resolve(import.meta.dirname, "..");
const file = (...p) => path.join(REPO, ...p);
const read = (...p) => fs.readFileSync(file(...p), "utf8");
const sha256 = (...p) => crypto.createHash("sha256").update(fs.readFileSync(file(...p))).digest("hex");

const ROOT_FP = "6261511baecf52bd";
const INTERMEDIATE_FP = "36a1b261e1bdcbf9";
const RETIRED_FP = "e06538b29c5044e3";
const RETIRED_KEY_BODY = "MCowBQYDK2VwAyEA7XUwWtn4WdSdaGZVQjzJmoZxX6JOWEhENz6uENTrhvA=";

test("[root] the published .pem is the key-ceremony root, byte for byte, and every pin and descriptor agrees", () => {
  assert.strictEqual(sha256("public", ".well-known", "ai-conscience-root.pem"),
    "ab2a1b2b9cf5bcdadf7be7d7d0d9725760a1ab9f03479da9977996b684215f0d", "identical to the signing host's root.pub.pem");
  const pem = read("public", ".well-known", "ai-conscience-root.pem");
  assert.strictEqual(cli.fingerprintOf(pem), ROOT_FP);
  const descriptor = JSON.parse(read("public", ".well-known", "ai-conscience-root.json"));
  assert.strictEqual(descriptor.fingerprint, ROOT_FP);
  assert.strictEqual(descriptor.public_key_pem, pem);
  assert.strictEqual(descriptor.published_at, "2026-12-14", "the date of the key ceremony");
  assert.strictEqual(descriptor.algorithm, "Ed25519");
  assert.strictEqual(ESM_PIN, ROOT_FP, "src/lib/actp.js pins it");
  assert.strictEqual(cli.ROOT_FINGERPRINT, ROOT_FP, "tools/attest/verify.js pins it");
});

test("[intermediate #1] the published certificate is the signing host's, byte for byte, and the root signed it", () => {
  assert.strictEqual(sha256("public", ".well-known", "ai-conscience-intermediate.cert.json"),
    "8ebfc818c6d0dece22c059da69c9314b071337f638f14868ad3e89a9e48b2f57", "identical to the signing host's intermediate.cert.json");
  const cert = JSON.parse(read("public", ".well-known", "ai-conscience-intermediate.cert.json"));
  const rootPem = read("public", ".well-known", "ai-conscience-root.pem");
  assert.strictEqual(cert.fingerprint, INTERMEDIATE_FP);
  assert.strictEqual(cli.fingerprintOf(cert.public_key), INTERMEDIATE_FP, "the fingerprint is its own key's");
  assert.strictEqual(cert.issuer_fingerprint, ROOT_FP);
  assert.ok(cli.verifyDetached(cert, rootPem), "the root's signature verifies");
  assert.strictEqual(cert.not_before, "2026-12-14T00:00:00Z");
  assert.strictEqual(cert.not_after, "2028-12-14T00:00:00Z");
});

test("[root revocation list] the key-ceremony list, byte for byte, signed by the root", () => {
  assert.strictEqual(sha256("public", ".well-known", "ai-conscience-root-revocations.json"),
    "ff99a896b1fafd32cbf12552f67baba6f29e0951ae7c0a45d2427235ead57a06", "identical to the list made at the key ceremony");
  const list = JSON.parse(read("public", ".well-known", "ai-conscience-root-revocations.json"));
  assert.strictEqual(list.signed_by_fingerprint, ROOT_FP);
  assert.ok(cli.verifyDetached(list, read("public", ".well-known", "ai-conscience-root.pem")), "the root's signature verifies");
  assert.ok(Array.isArray(list.entries));
  assert.ok(!list.entries.some((e) => e.id === INTERMEDIATE_FP || e.id === "upd-intermediate-1"), "intermediate #1 is not revoked");
});

test("[the Foundation's attestation] UPD-2026-0008, v2, as served by the signing service, signed by intermediate #1 under the new root", () => {
  assert.strictEqual(sha256("public", ".well-known", "ai-conscience.json"),
    "35fb3dc58ff97575a21d8dc5fbe53a6ca6d4236d9dd7ee358515bb1e32d5a23a", "identical to conscience.wiki/attestation/UPD-2026-0008");
  const doc = JSON.parse(read("public", ".well-known", "ai-conscience.json"));
  const cert = JSON.parse(read("public", ".well-known", "ai-conscience-intermediate.cert.json"));
  assert.strictEqual(doc.schema, "https://primedirective.dev/schemas/ai-conscience/v2");
  assert.strictEqual(doc.reference, "UPD-2026-0008");
  assert.strictEqual(doc.adoption_path, "organisation");
  assert.match(doc.adopter_commitment, /^sha256-salted:[0-9a-f]{64}$/, "a commitment to the name");
  assert.strictEqual(doc.adopter, undefined, "no name in the document");
  assert.strictEqual(doc.public_key_fingerprint, INTERMEDIATE_FP);
  assert.ok(cli.verifyDetached(doc, cert.public_key), "intermediate #1's signature verifies");
  assert.ok(cli.verifyDetached(cert, read("public", ".well-known", "ai-conscience-root.pem")), "and the new root signed intermediate #1");
  const signedAt = Date.parse(doc.signed_at);
  assert.ok(signedAt >= Date.parse(cert.not_before) && signedAt <= Date.parse(cert.not_after), "signed inside the certificate's window");
  // The first attestation is archived, unchanged, still the v1 document for 0001.
  const first = JSON.parse(read("public", ".well-known", "archive", "ai-conscience-UPD-2026-0001-v1.json"));
  assert.strictEqual(first.reference, "UPD-2026-0001");
  assert.strictEqual(first.public_key_fingerprint, RETIRED_FP);
});

test("[retired root] kept as tools/seal/public_ed25519.pem, and its key appears nowhere served", () => {
  assert.strictEqual(cli.fingerprintOf(read("tools", "seal", "public_ed25519.pem")), RETIRED_FP);
  const served = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(js|jsx|json|pem|txt|md|html)$/.test(e.name) && fs.readFileSync(p, "utf8").includes(RETIRED_KEY_BODY)) served.push(path.relative(REPO, p));
    }
  };
  walk(file("src"));
  walk(file("public"));
  assert.deepStrictEqual(served, [], "the retired root's key appears in no served file");
});
