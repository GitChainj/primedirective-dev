// src/lib/adoptionHash.js
//
// Pure module for the Universal Primary Directive adoption hash.
//
// Every adoption gets a deterministic SHA-256 "adoption hash" built from its
// public facts plus the hash of the Conscience text it was adopted against.
// Because it is deterministic and uses no secret key, anyone can recompute it
// from the public ledger and confirm a record has not been altered. This is
// public hash verification, not signing.
//
// Works in the browser and in Node (Web Crypto API: globalThis.crypto.subtle).

// ── The Conscience version anchor ──
//
// The anchor and its validator live in src/lib/conscienceVersion.js — one
// definition, one import path, imported and NOT re-exported. A consumer that
// needs CONSCIENCE_SHA256 imports it from there, not from here.
//
// conscienceVersion is a REQUIRED argument to the builders below and absence
// throws. See conscienceVersion.js for why it does not default to the constant.
//
// NOTE: an adoption hash is NOT a conscience hash. This module produces the
// former — a hash of one record's facts, with a conscience hash as its final
// field. See the "FOUR HASHES, TWO KINDS" note in ./conscienceVersion.js if you
// are trying to tell four 64-hex values apart.
import { requireConscienceVersion } from "./conscienceVersion.js";

// The version prefix binds the hash format to a covenant version, so a future
// format change cannot collide with existing adoption hashes.
const ADOPTION_PREFIX = "UPD-COVENANT-v1";

// Normalise the name for hash stability: trim surrounding whitespace and
// lowercase, so "John Strand", " john strand " and "JOHN STRAND" all verify
// to the same hash. The display name is stored separately in the ledger.
function normaliseName(name) {
  return String(name == null ? "" : name).trim().toLowerCase();
}

// Build the deterministic string that gets hashed:
//   UPD-COVENANT-v1|{name}|{path}|{date}|{conscience_sha256}
//
// conscienceVersion is required — see the note on the constant above.
export function buildAdoptionString({ name, path, date, conscienceVersion }) {
  return [
    ADOPTION_PREFIX,
    normaliseName(name),
    String(path == null ? "" : path).trim(),
    String(date == null ? "" : date).trim(),
    requireConscienceVersion(conscienceVersion),
  ].join("|");
}

// Convert an ArrayBuffer of hash bytes to a lowercase hex string.
function bufferToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

// Compute the SHA-256 hex of the adoption string via the Web Crypto API.
// Returns a Promise resolving to the 64-char lowercase hex adoption hash.
export async function computeAdoptionHash({ name, path, date, conscienceVersion }) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is not available in this environment.");
  }
  const input = buildAdoptionString({ name, path, date, conscienceVersion });
  const bytes = new TextEncoder().encode(input);
  const digest = await subtle.digest("SHA-256", bytes);
  return bufferToHex(digest);
}

// ── Recipe A: the commitment hash ──
//
// A v2.1 adoption publishes an adopter_commitment (UPD-ADOPTER-v1) instead of a
// cleartext name, and its ledger hash commits to that commitment under a
// distinct, domain-separated prefix — so a name can never collide with a
// commitment in the hashed slot. The recipe is recorded on the row as
// hash_recipe; an ABSENT marker means the legacy name recipe above, which is why
// rows 0001/0006/0007 (no marker) are never re-hashed or edited.

// The hash_recipe marker value for the commitment recipe. It is also the prefix
// of the hashed string: the marker and the recipe are the same name.
export const COMMITMENT_RECIPE = "UPD-ADOPT-COMMIT-v1";

function requireCommitment(commitment) {
  const v = String(commitment == null ? "" : commitment).trim();
  if (!v) throw new Error("adopter_commitment is required for the commitment hash recipe");
  return v;
}

// UPD-ADOPT-COMMIT-v1|{adopter_commitment}|{path}|{date}|{conscience_sha256}
// Reads the commitment, never a name.
export function buildCommitmentString({ adopter_commitment, path, date, conscienceVersion }) {
  return [
    COMMITMENT_RECIPE,
    requireCommitment(adopter_commitment),
    String(path == null ? "" : path).trim(),
    String(date == null ? "" : date).trim(),
    requireConscienceVersion(conscienceVersion),
  ].join("|");
}

export async function computeCommitmentHash({ adopter_commitment, path, date, conscienceVersion }) {
  const subtle = globalThis.crypto && globalThis.crypto.subtle;
  if (!subtle) {
    throw new Error("Web Crypto API (crypto.subtle) is not available in this environment.");
  }
  const input = buildCommitmentString({ adopter_commitment, path, date, conscienceVersion });
  const bytes = new TextEncoder().encode(input);
  const digest = await subtle.digest("SHA-256", bytes);
  return bufferToHex(digest);
}

// Which recipe a ledger row is hashed under. ABSENT/undefined marker is the
// legacy name recipe; the commitment marker selects the commitment recipe; any
// other value throws — an unknown recipe must never silently fall back.
export function recipeFor(row) {
  const marker = row && row.hash_recipe;
  if (marker === undefined || marker === null) return "legacy";
  if (marker === COMMITMENT_RECIPE) return "commitment";
  throw new Error(`unknown adoption hash recipe: ${JSON.stringify(marker)}`);
}

// THE one place that recomputes a row's hash. The ledger UI, /verify and the
// ledger curator all call this, so "recompute this row" has a single definition
// and the two recipes can never drift between call sites. Verifies against the
// row's OWN recorded conscience_version, never the current constant.
export function recomputeRowHash(row) {
  if (recipeFor(row) === "commitment") {
    return computeCommitmentHash({
      adopter_commitment: row.adopter_commitment,
      path: row.path,
      date: row.date,
      conscienceVersion: row.conscience_version,
    });
  }
  return computeAdoptionHash({
    name: row.name,
    path: row.path,
    date: row.date,
    conscienceVersion: row.conscience_version,
  });
}
