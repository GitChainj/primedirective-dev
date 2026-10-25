// src/lib/adopterCommitment.js
//
// UPD-ADOPTER-v1 salted commitment to an adopter's name. The public ledger and
// the attestation carry the commitment; the name and its salt are held privately
// so the adopter can later prove the commitment. A third party given name + salt
// + the published commitment recomputes it from this recipe alone — no secret.
//
// Node only (node:crypto): commitments are made server-side at adoption time and
// by the ledger curator, never in the browser.

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

const DOMAIN = "UPD-ADOPTER-v1";
const SEP = Buffer.from([0x00]);
const MIN_SALT_BYTES = 16; // 128-bit floor
const PREFIX = "sha256-salted:";

// NFC + trim, NO case-folding: the display name's case is meaningful, and the
// adopter reproduces it exactly when proving the commitment.
export function normaliseAdopterName(name) {
  return String(name == null ? "" : name).normalize("NFC").trim();
}

// A fresh salt. >=16 bytes (128-bit); callers may ask for more, never less.
export function newSalt(bytes = MIN_SALT_BYTES) {
  if (!Number.isInteger(bytes) || bytes < MIN_SALT_BYTES) {
    throw new Error(`salt must be at least ${MIN_SALT_BYTES} bytes`);
  }
  return randomBytes(bytes);
}

// Accept a salt as a Buffer/Uint8Array or a hex string (hex is how the adopter
// holds it).
function saltToBuffer(salt) {
  if (Buffer.isBuffer(salt)) return salt;
  if (salt instanceof Uint8Array) return Buffer.from(salt);
  if (typeof salt === "string") {
    if (salt.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(salt)) {
      throw new Error("salt hex string must be an even number of hex digits");
    }
    return Buffer.from(salt, "hex");
  }
  throw new Error("salt must be a Buffer, Uint8Array, or hex string");
}

// commitment = sha256( utf8("UPD-ADOPTER-v1") || 0x00 || utf8(NFC(trim(name))) || 0x00 || salt )
// encoded "sha256-salted:<lowercase hex>".
export function commitAdopterName(name, salt) {
  const saltBuf = saltToBuffer(salt);
  if (saltBuf.length < MIN_SALT_BYTES) {
    throw new Error(`salt must be at least ${MIN_SALT_BYTES} bytes`);
  }
  const digest = createHash("sha256")
    .update(Buffer.from(DOMAIN, "utf8"))
    .update(SEP)
    .update(Buffer.from(normaliseAdopterName(name), "utf8"))
    .update(SEP)
    .update(saltBuf)
    .digest("hex");
  return PREFIX + digest;
}

// Constant-time comparison of a recomputed commitment against a published one.
// Returns false (never throws) on any malformed input.
export function verifyAdopterCommitment(name, salt, commitment) {
  let expected;
  try {
    expected = commitAdopterName(name, salt);
  } catch {
    return false;
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(String(commitment == null ? "" : commitment), "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
