// src/lib/adopterCommitment.js
//
// UPD-ADOPTER-v1 salted commitment to an adopter's name. The public ledger and
// the attestation carry the commitment; the name and its salt are held privately
// so the adopter can later prove the commitment. A third party given name + salt
// + the published commitment recomputes it from this recipe alone — no secret.
//
// ONE implementation for the server and the browser. The adoption
// (api/_lib/adoptionCore.js) makes commitments with it, and the verify page's
// name-and-salt check (src/wiki/NameSaltCheck.jsx) recomputes them with it, in
// the browser, sending nothing anywhere. It uses only the Web Crypto API
// (globalThis.crypto), which Node and every current browser provide — the same
// choice as src/lib/adoptionHash.js — so there is no second copy of the recipe.

const DOMAIN = "UPD-ADOPTER-v1";
const MIN_SALT_BYTES = 16; // 128-bit floor
const PREFIX = "sha256-salted:";
const COMMITMENT_RE = /^sha256-salted:[0-9a-f]{64}$/;

function webCrypto() {
  const c = globalThis.crypto;
  if (!c || !c.subtle || !c.getRandomValues) {
    throw new Error("Web Crypto API (crypto.subtle) is not available in this environment.");
  }
  return c;
}

// NFC, then trim, NO case-folding: the display name's case is meaningful, and
// the adopter reproduces it exactly when proving the commitment. (The published
// recipe reads NFC(trim(name)); for every input the two orders give the same
// string — see test/name-salt-check.test.js — and this order is the one every
// existing commitment was made with.)
export function normaliseAdopterName(name) {
  return String(name == null ? "" : name).normalize("NFC").trim();
}

export function bytesToHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

// A fresh salt. >=16 bytes (128-bit); callers may ask for more, never less.
export function newSalt(bytes = MIN_SALT_BYTES) {
  if (!Number.isInteger(bytes) || bytes < MIN_SALT_BYTES) {
    throw new Error(`salt must be at least ${MIN_SALT_BYTES} bytes`);
  }
  return webCrypto().getRandomValues(new Uint8Array(bytes));
}

// Accept a salt as a Uint8Array (a Node Buffer is one) or a hex string (hex is
// how the adopter holds it).
function saltToBytes(salt) {
  if (salt instanceof Uint8Array) return new Uint8Array(salt);
  if (typeof salt === "string") {
    if (salt.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(salt)) {
      throw new Error("salt hex string must be an even number of hex digits");
    }
    return hexToBytes(salt);
  }
  throw new Error("salt must be a Uint8Array or hex string");
}

// The exact bytes hashed — the single definition of the recipe:
//   utf8("UPD-ADOPTER-v1") || 0x00 || utf8(normalised name) || 0x00 || salt
export function adopterCommitmentBytes(name, salt) {
  const saltBytes = saltToBytes(salt);
  if (saltBytes.length < MIN_SALT_BYTES) {
    throw new Error(`salt must be at least ${MIN_SALT_BYTES} bytes`);
  }
  const enc = new TextEncoder();
  const domain = enc.encode(DOMAIN);
  const nameBytes = enc.encode(normaliseAdopterName(name));
  const out = new Uint8Array(domain.length + 1 + nameBytes.length + 1 + saltBytes.length);
  let i = 0;
  out.set(domain, i); i += domain.length;
  out[i++] = 0x00;
  out.set(nameBytes, i); i += nameBytes.length;
  out[i++] = 0x00;
  out.set(saltBytes, i);
  return out;
}

// commitment = sha256( adopterCommitmentBytes(name, salt) ), encoded
// "sha256-salted:<lowercase hex>".
export async function commitAdopterName(name, salt) {
  const bytes = adopterCommitmentBytes(name, salt);
  const digest = await webCrypto().subtle.digest("SHA-256", bytes);
  return PREFIX + bytesToHex(new Uint8Array(digest));
}

// Full-length comparison of a recomputed commitment against a published one.
// Resolves false (never rejects) on any malformed input.
export async function verifyAdopterCommitment(name, salt, commitment) {
  let expected;
  try {
    expected = await commitAdopterName(name, salt);
  } catch {
    return false;
  }
  const given = String(commitment == null ? "" : commitment);
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

// ── The public name-and-salt check (the verify page) ──
//
// The salt as the confirmation page shows it: 32 lowercase hex characters (16
// bytes). Surrounding whitespace is ignored and capitals are accepted; nothing
// else is. Returns the normalised hex, or null.
export const SALT_INPUT_RE = /^[0-9a-f]{32}$/;
export function parseSaltInput(raw) {
  const s = String(raw == null ? "" : raw).trim().toLowerCase();
  return SALT_INPUT_RE.test(s) ? s : null;
}

// { result: "match" | "no_match" | "bad_salt" } and nothing else. Runs entirely
// here: no request, no storage, nothing kept. A malformed commitment is a
// no_match (the page only ever passes the ledger's own).
export async function checkNameAndSalt({ name, salt, commitment }) {
  const saltHex = parseSaltInput(salt);
  if (!saltHex) return { result: "bad_salt" };
  if (typeof commitment !== "string" || !COMMITMENT_RE.test(commitment)) return { result: "no_match" };
  return { result: (await verifyAdopterCommitment(name, saltHex, commitment)) ? "match" : "no_match" };
}
