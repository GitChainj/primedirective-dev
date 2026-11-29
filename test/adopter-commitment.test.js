// The UPD-ADOPTER-v1 salted commitment recipe. A fixed known-answer vector pins
// the recipe so a refactor cannot silently change what a published commitment
// means; the rest cover normalisation, salt rules, encoding, and verification.

import test from "node:test";
import assert from "node:assert";

import {
  normaliseAdopterName,
  newSalt,
  commitAdopterName,
  verifyAdopterCommitment,
} from "../src/lib/adopterCommitment.js";

const PATTERN = /^sha256-salted:[0-9a-f]{64}$/;
const SALT_HEX = "000102030405060708090a0b0c0d0e0f"; // 16 bytes

test("known-answer vector pins the recipe (do not edit without a migration)", async () => {
  assert.strictEqual(
    await commitAdopterName("Example Adopter", SALT_HEX),
    "sha256-salted:2a27772ae08922c45b0ef9fda59b8057b97bb9a628e4b1e3cc6d65dfcf41ff03",
  );
  // Salt as bytes gives the identical commitment.
  assert.strictEqual(
    await commitAdopterName("Example Adopter", Buffer.from(SALT_HEX, "hex")),
    await commitAdopterName("Example Adopter", SALT_HEX),
  );
});

test("normalisation: NFC-equivalent names commit identically", async () => {
  const composed = "caf" + String.fromCodePoint(0x00e9);    // e-acute, one code point
  const decomposed = "cafe" + String.fromCodePoint(0x0301); // e + combining acute
  assert.notStrictEqual(composed, decomposed); // genuinely different code points
  assert.strictEqual(
    await commitAdopterName(composed, SALT_HEX),
    await commitAdopterName(decomposed, SALT_HEX),
  );
  assert.strictEqual(normaliseAdopterName(decomposed), composed);
});

test("normalisation: surrounding whitespace is trimmed", async () => {
  assert.strictEqual(
    await commitAdopterName("  Example Adopter  ", SALT_HEX),
    await commitAdopterName("Example Adopter", SALT_HEX),
  );
  assert.strictEqual(normaliseAdopterName("  Example Adopter  "), "Example Adopter");
});

test("normalisation: case is significant (no case-folding)", async () => {
  assert.notStrictEqual(
    await commitAdopterName("Example Adopter", SALT_HEX),
    await commitAdopterName("example adopter", SALT_HEX),
  );
});

test("salt shorter than 16 bytes is rejected", async () => {
  assert.throws(() => newSalt(8), /at least 16/);
  await assert.rejects(commitAdopterName("x", Buffer.alloc(15)), /at least 16/);
  const s = newSalt();
  assert.strictEqual(s.length, 16);
  assert.strictEqual(newSalt(32).length, 32);
});

test("output matches the schema pattern", async () => {
  assert.match(await commitAdopterName("Any Name", SALT_HEX), PATTERN);
});

test("verify: true for the right pair, false for wrong name / salt / commitment", async () => {
  const commitment = await commitAdopterName("Example Adopter", SALT_HEX);
  assert.strictEqual(await verifyAdopterCommitment("Example Adopter", SALT_HEX, commitment), true);
  assert.strictEqual(await verifyAdopterCommitment("Another Adopter", SALT_HEX, commitment), false);
  assert.strictEqual(
    await verifyAdopterCommitment("Example Adopter", "0f0e0d0c0b0a09080706050403020100", commitment),
    false,
  );
  assert.strictEqual(
    await verifyAdopterCommitment("Example Adopter", SALT_HEX, "sha256-salted:" + "0".repeat(64)),
    false,
  );
});
