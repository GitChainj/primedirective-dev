// C9: the ledger curator reads C8 commitment issues into commitment rows, keeps
// legacy / AI rows unchanged, and recomputes EVERY row's hash through the lib's
// recipe selector. These tests drive the curator's PURE, exported functions
// (parseIssue, orderedRow, verifySeededRow) only.
//
// Importing the module must NOT run main(): the realpath guard at the foot of
// curate-ledger.mjs sees that THIS test file — not the curator — is the process
// entry point. So this suite completes without a `gh` call and without reading or
// writing public/api/adoptions.json (except the read-only load in (f)). That the
// suite runs at all is the proof the guard holds.

import test from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { parseIssue, orderedRow, verifySeededRow, deriveStatus, statusForSeed, expiresFor } from "../scripts/curate-ledger.mjs";
import { recomputeRowHash, COMMITMENT_RECIPE } from "../src/lib/adoptionHash.js";
import { CONSCIENCE_SHA256 } from "../src/lib/conscienceVersion.js";

const DATE = "2026-10-27";
const labelled = (...names) => ({ labels: names.map((name) => ({ name })) });
const COMMITMENT = "sha256-salted:" + "a".repeat(64);

// A C8-shaped commitment issue (person / organisation): name-free title, no Name
// line, the four Verification labels, and an Adoption hash computed through the
// SAME selector the curator uses — so a well-formed issue verifies. Overrides let
// a test corrupt one field; an explicit `hash` override skips the recompute (so a
// test can supply a bogus recipe without the selector throwing).
async function commitmentIssue(over = {}) {
  const reference = over.reference ?? "UPD-2026-0101";
  const path = over.path ?? "person";
  const adopter_commitment = over.adopter_commitment ?? COMMITMENT;
  const commitmentRecipe = over.commitmentRecipe ?? "UPD-ADOPTER-v1";
  const hash_recipe = over.hash_recipe ?? COMMITMENT_RECIPE;
  const conscience_version = over.conscience_version ?? CONSCIENCE_SHA256;
  const hash = over.hash ?? await recomputeRowHash({ adopter_commitment, path, date: DATE, conscience_version, hash_recipe });
  const lines = [
    `**Reference:** ${reference}`,
    `**Adoption date:** ${DATE}`,
    `**Path:** ${path}`,
    `**Adopter commitment:** ${adopter_commitment}`,
    `**Commitment recipe:** ${commitmentRecipe}`,
    `**Hash recipe:** ${hash_recipe}`,
    `**Adoption hash:** ${hash}`,
    `**Conscience version (SHA-256):** \`${conscience_version}\``,
  ];
  // R6a: a single-individual ai-system commitment issue is the hybrid — commitment
  // shape PLUS the identity lines. Appended only when a DID is given.
  if (over.adopterDid) {
    lines.push(`**Adopter DID:** ${over.adopterDid}`);
    lines.push(`**Key custody:** ${over.keyCustody ?? "self_generated"}`);
    lines.push(`**Comprehension:** ${over.comprehension ?? "asserted"}`);
  }
  return { number: 101, title: `Adoption (${path}): ${reference}`, body: lines.join("\n"), hash };
}

// A legacy / AI-shaped issue: the name lives in the title, the hash carries the
// "(SHA-256)" label, AI fields are optional. Hash computed through the legacy
// recipe (no hash_recipe marker).
async function legacyIssue(over = {}) {
  const reference = over.reference ?? "UPD-2026-0102";
  const path = over.path ?? "person";
  const name = over.name ?? "Jane Example";
  const conscience_version = over.conscience_version ?? CONSCIENCE_SHA256;
  const hash = over.hash ?? await recomputeRowHash({ name, path, date: DATE, conscience_version });
  const lines = [
    `**Reference:** ${reference}`,
    `**Adoption date:** ${DATE}`,
    `**Path:** ${path}`,
    `**Adoption hash (SHA-256):** \`${hash}\``,
    `**Conscience version (SHA-256):** \`${conscience_version}\``,
  ];
  if (over.adopterDid) lines.push(`**Adopter DID:** ${over.adopterDid}`);
  if (over.keyCustody) lines.push(`**Key custody:** ${over.keyCustody}`);
  return { number: 102, title: `Adoption (${path}): ${name}`, body: lines.join("\n"), hash };
}

test("(a) a C8 person commitment issue → a commitment row; no name; recomputeRowHash(row) === hash", async () => {
  const issue = await commitmentIssue();
  const row = parseIssue(issue);
  assert.ok(row, "the commitment issue must parse");
  assert.strictEqual(row.name, null, "a commitment row carries no name");
  assert.strictEqual(row.adopter_commitment, COMMITMENT);
  assert.strictEqual(row.hash_recipe, COMMITMENT_RECIPE);
  assert.strictEqual(row.path, "person");
  assert.strictEqual(row.date, DATE);
  assert.strictEqual(row.conscience_version, CONSCIENCE_SHA256);
  assert.strictEqual(row.hash, issue.hash);
  assert.strictEqual(await recomputeRowHash(row), row.hash, "the row must verify through the selector");
});

test("(b) a tampered adoption hash fails verification — the curator REFUSES it", async () => {
  const good = await commitmentIssue();
  // Flip the last hex digit: still a valid 64-hex string, so it still PARSES — the
  // mismatch is caught by recompute, exactly as the curator's REFUSED gate does.
  const tampered = good.hash.slice(0, -1) + (good.hash.slice(-1) === "b" ? "c" : "b");
  const issue = await commitmentIssue({ hash: tampered });
  const row = parseIssue(issue);
  assert.ok(row, "a format-valid hash still parses; verification is what rejects it");
  assert.strictEqual(row.hash, tampered);
  const verdict = await verifySeededRow(row);
  assert.strictEqual(verdict.ok, false, "a tampered hash must not verify");
});

test("(c) a bogus **Hash recipe:** → parseIssue returns null", async () => {
  const issue = await commitmentIssue({ hash_recipe: "bogus", hash: "0".repeat(64) });
  assert.strictEqual(parseIssue(issue), null, "an unknown hash recipe must not curate");
});

test("(d) a legacy person issue → parsed as before, with the name from the title", async () => {
  const issue = await legacyIssue();
  const row = parseIssue(issue);
  assert.ok(row);
  assert.strictEqual(row.name, "Jane Example");
  assert.strictEqual(row.adopter_commitment, undefined, "a legacy row has no commitment");
  assert.strictEqual(row.hash_recipe, undefined, "a legacy row has no hash_recipe marker");
  assert.strictEqual(await recomputeRowHash(row), row.hash, "the legacy row verifies through the selector");
});

test("(d') an AI issue with a DID → name and adopter_did parsed under the legacy recipe", async () => {
  const issue = await legacyIssue({
    reference: "UPD-2026-0006",
    path: "ai-system",
    name: "Example Agent",
    adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
    keyCustody: "self_generated",
  });
  const row = parseIssue(issue);
  assert.ok(row);
  assert.strictEqual(row.name, "Example Agent");
  assert.strictEqual(row.adopter_did, "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ");
  assert.strictEqual(row.hash_recipe, undefined);
});

test("(e) orderedRow: canonical order + null omission; a legacy row round-trips byte-identical", () => {
  const legacy = {
    reference: "UPD-2026-0001", name: "John Strand", path: "person", date: "2026-05-03",
    hash: "ab".repeat(32), conscience_version: "cd".repeat(32), status: "confirmed",
  };
  assert.strictEqual(JSON.stringify(orderedRow(legacy)), JSON.stringify(legacy), "a legacy row must be byte-identical");

  const commitment = {
    reference: "UPD-2026-0101", name: null, adopter_commitment: COMMITMENT, path: "person", date: DATE,
    hash: "ef".repeat(32), hash_recipe: COMMITMENT_RECIPE, conscience_version: "cd".repeat(32),
    adopter_did: null, key_custody: null, comprehension: null, status: "confirmed",
  };
  const ordered = orderedRow(commitment);
  assert.deepStrictEqual(
    Object.keys(ordered),
    ["reference", "adopter_commitment", "path", "date", "hash", "hash_recipe", "conscience_version", "status"],
    "a commitment row omits name and the empty AI columns, in canonical order",
  );
  assert.ok(!("name" in ordered), "no name key on a commitment row");
});

test("(f) every live row in public/api/adoptions.json verifies through verifySeededRow", async () => {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const ledger = JSON.parse(readFileSync(join(__dirname, "..", "public", "api", "adoptions.json"), "utf8"));
  assert.ok(ledger.adoptions.length >= 1, "the ledger must have rows to verify");
  for (const row of ledger.adoptions) {
    const verdict = await verifySeededRow(row);
    assert.strictEqual(verdict.ok, true, `${row.reference} must verify (${verdict.detail || "ok"})`);
  }
});

// (g) The drift set (stableKeys) is a const local to main(); it is not exported,
// so it cannot be driven from a unit test without running main() — which the guard
// and this suite's design forbid. Its membership (adopter_commitment + hash_recipe
// added) is covered by the Step 2 diff review, not here.
test("(g) drift set includes adopter_commitment + hash_recipe", {
  skip: "stableKeys is local to main() and not exported — not drivable from a unit test; covered by the Step 2 diff",
}, () => {});

test("(h) R6a hybrid: a single-individual AI commitment issue keeps its DID through curation", async () => {
  const did = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
  const issue = await commitmentIssue({ reference: "UPD-2026-0108", path: "ai-system", adopterDid: did, keyCustody: "self_generated" });
  const row = parseIssue(issue);
  assert.ok(row, "the hybrid issue must parse");
  // Commitment identity, not a name — the erasable half.
  assert.strictEqual(row.name, null, "a commitment row carries no name");
  assert.strictEqual(row.adopter_commitment, COMMITMENT);
  assert.strictEqual(row.hash_recipe, COMMITMENT_RECIPE);
  // The identity key survives the commitment branch (the crux of the hybrid) — a
  // pre-R6a curator nulled these, leaving the AI unchallengeable.
  assert.strictEqual(row.adopter_did, did, "the DID must be parsed in the commitment branch");
  assert.strictEqual(row.key_custody, "self_generated");
  assert.strictEqual(row.comprehension, "asserted");
  // And it still verifies through the recipe selector (commitment recipe).
  assert.strictEqual(await recomputeRowHash(row), row.hash, "the hybrid row verifies through the selector");
});

// ── R6b: lifecycle status + 12-month lifetime ──

test("(i) deriveStatus: revoked / withdrawn labels → distinct terminal statuses; precedence; regressions", () => {
  assert.strictEqual(deriveStatus(labelled("adoption-ai-system", "revoked")), "revoked");
  assert.strictEqual(deriveStatus(labelled("adoption-person", "withdrawn")), "withdrawn");
  // revoked (Foundation) outranks withdrawn if both are somehow present.
  assert.strictEqual(deriveStatus(labelled("withdrawn", "revoked")), "revoked");
  // Unchanged behaviour: org-pending → provisional; everything else → confirmed.
  assert.strictEqual(deriveStatus(labelled("adoption-organisation", "org-pending-verification")), "provisional");
  assert.strictEqual(deriveStatus(labelled("adoption-organisation", "org-pending-verification", "org-verified")), "confirmed");
  assert.strictEqual(deriveStatus(labelled("adoption-person")), "confirmed");
});

test("(j) statusForSeed preserves a terminal status; defaults to confirmed", () => {
  assert.strictEqual(statusForSeed({ status: "revoked" }), "revoked");
  assert.strictEqual(statusForSeed({ status: "withdrawn" }), "withdrawn");
  assert.strictEqual(statusForSeed({ status: "provisional" }), "provisional");
  assert.strictEqual(statusForSeed({}), "confirmed");
});

test("(k) expiresFor: adopted_date + 12 months, a larger existing value preserved, unparseable → null", () => {
  assert.strictEqual(expiresFor("2026-05-03"), "2027-05-03");
  // A later (renewal-bumped) expiry survives re-curation; an earlier one is replaced.
  assert.strictEqual(expiresFor("2026-05-03", "2030-01-01"), "2030-01-01");
  assert.strictEqual(expiresFor("2026-05-03", "2026-01-01"), "2027-05-03");
  // An unparseable adopted date yields null — the caller leaves expires unset and
  // warns, rather than crashing the whole run.
  assert.strictEqual(expiresFor("not-a-date"), null);
  assert.strictEqual(expiresFor(""), null);
  assert.strictEqual(expiresFor(undefined), null);
});

test("(l) expires is NOT in the curator's drift-warning set (it updates, like status)", () => {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const src = readFileSync(join(__dirname, "..", "scripts", "curate-ledger.mjs"), "utf8");
  const m = src.match(/const stableKeys = \[[^\]]*\]/);
  assert.ok(m, "the stableKeys drift set must be present");
  assert.ok(!/\bexpires\b/.test(m[0]), "expires must not be in the drift-warning set");
  assert.ok(!/"status"/.test(m[0]), "status is likewise not in the drift set (sanity on the assertion)");
});
