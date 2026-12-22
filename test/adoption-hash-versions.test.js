// Version-aware verification — the hash contract's central promise.
//
// src/lib/adoptionHash.js has always promised that "past adoptions remain
// verifiable against the version they were made under". Until 2026-10-15 it did
// not keep that promise: buildAdoptionString appended the module-level
// CONSCIENCE_SHA256, so the first revision of public/api/fragment.txt would have
// broken verification of every existing adoption at once. Measured before the
// fix: 3/3 rows verified, and 0/3 verified against a revised-text anchor.
//
// These tests pin the fix:
//   1. ACCEPTANCE — all three live rows verify against their OWN recorded anchor
//   2. the anchor is genuinely part of the hashed input
//   3. THE REGRESSION — a past row still verifies after the covenant text moves
//   4. the anchor is REQUIRED; absence throws rather than defaulting
//   5. the browser module and the server mirror agree
//   6. no verification call site reaches for the current constant
//
// Note on fixtures: a test that verifies an EXISTING row uses that row's literal
// recorded conscience_version, never CONSCIENCE_SHA256. The constant moves when
// the covenant text is revised; a row's recorded anchor does not. Coupling a
// row's expected hash to the constant would make these tests pass today and fail
// after the next text change — reintroducing, in the test suite, the exact drift
// the fix removes. CONSCIENCE_SHA256 appears below only where a NEW adoption is
// minted under the current text.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";

import {
  buildAdoptionString,
  computeAdoptionHash,
  buildCommitmentString,
  computeCommitmentHash,
  recipeFor,
  recomputeRowHash,
  COMMITMENT_RECIPE,
} from "../src/lib/adoptionHash.js";
// The anchor and its validator come from the leaf that defines them. Neither
// adoptionHash.js nor adoptionCore.js re-exports them, so this is the only
// import path — which is the property the single-source commit established.
import {
  CONSCIENCE_SHA256,
  CONSCIENCE_VERSION_REQUIRED,
  requireConscienceVersion,
} from "../src/lib/conscienceVersion.js";
import * as core from "../api/_lib/adoptionCore.js";
import * as hash from "../src/lib/adoptionHash.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const LEDGER = JSON.parse(read("public", "api", "adoptions.json")).adoptions;
// The three frozen rows are the only name-recipe rows; every later row uses the
// commitment recipe and is checked through recomputeRowHash, as the site does.
const FROZEN_LEGACY = ["UPD-2026-0001", "UPD-2026-0006", "UPD-2026-0007"];
const LEGACY = LEDGER.filter((r) => recipeFor(r) === "legacy");

// UPD-2026-0001's own recorded anchor, as a literal. See the fixture note above.
const ROW_0001_ANCHOR =
  "b2b16b00498530ef4a5b5af39d7a2d3316416447e298a0b5cfb506b36023abb7";
const PART1_ANCHOR =
  "1033c76b87d97cfa89f8e535de51ca7872a771df1f52797f6d838327462383c3";

// A plausible future anchor: what the constant becomes after any text revision.
// Not a real hash of anything — it only has to differ.
const FUTURE_ANCHOR = "f".repeat(64);

test("ACCEPTANCE: every live ledger row verifies against its own recorded anchor", async () => {
  assert.deepStrictEqual(LEGACY.map((r) => r.reference).sort(), FROZEN_LEGACY, "the three frozen rows are the only name-recipe rows");

  for (const row of LEGACY) {
    assert.match(
      String(row.conscience_version),
      /^[0-9a-f]{64}$/,
      `${row.reference} must record a full 64-hex conscience_version to be verifiable`,
    );
    const recomputed = await computeAdoptionHash({
      name: row.name,
      path: row.path,
      date: row.date,
      conscienceVersion: row.conscience_version,
    });
    assert.strictEqual(
      recomputed,
      String(row.hash).toLowerCase(),
      `${row.reference} must verify against its own recorded conscience_version`,
    );
  }
  for (const row of LEDGER) {
    assert.strictEqual(await recomputeRowHash(row), String(row.hash).toLowerCase(), `${row.reference} verifies by its own recipe`);
  }
});

test("the Part-1 anchor has not moved", async () => {
  const anchor = await computeAdoptionHash({
    name: "John Strand",
    path: "person",
    date: "2026-05-03",
    conscienceVersion: ROW_0001_ANCHOR,
  });
  assert.strictEqual(anchor, PART1_ANCHOR, "the founding adoption hash is immovable");
  // And it is row 0001's stored hash, not merely a matching constant.
  const row = LEDGER.find((r) => r.reference === "UPD-2026-0001");
  assert.strictEqual(row.hash, PART1_ANCHOR);
  assert.strictEqual(row.conscience_version, ROW_0001_ANCHOR);
});

test("the anchor is genuinely part of the hashed input", async () => {
  const facts = { name: "Example", path: "person", date: "2026-01-01" };
  const a = await computeAdoptionHash({ ...facts, conscienceVersion: ROW_0001_ANCHOR });
  const b = await computeAdoptionHash({ ...facts, conscienceVersion: FUTURE_ANCHOR });
  assert.notStrictEqual(a, b, "a different anchor must produce a different hash");

  // And it occupies the fifth, final field of the canonical string.
  const s = buildAdoptionString({ ...facts, conscienceVersion: ROW_0001_ANCHOR });
  const parts = s.split("|");
  assert.strictEqual(parts.length, 5);
  assert.strictEqual(parts[0], "UPD-COVENANT-v1");
  assert.strictEqual(parts[4], ROW_0001_ANCHOR);
});

test("THE REGRESSION: past rows still verify after the covenant text is revised", async () => {
  // Simulates the state after a text change: the current constant is no longer
  // what these rows were adopted under. Before the fix this was 0/3.
  assert.notStrictEqual(
    FUTURE_ANCHOR,
    ROW_0001_ANCHOR,
    "the simulated future anchor must differ from the recorded one",
  );

  for (const row of LEDGER) {
    const withOwn = await recomputeRowHash(row);
    assert.strictEqual(
      withOwn,
      String(row.hash).toLowerCase(),
      `${row.reference} must survive a covenant-text revision`,
    );

    // And verifying it against the hypothetical new constant must NOT match —
    // which is why the anchor has to come from the row.
    const withFuture = await recomputeRowHash({ ...row, conscience_version: FUTURE_ANCHOR });
    assert.notStrictEqual(
      withFuture,
      String(row.hash).toLowerCase(),
      `${row.reference}: the current-constant path is exactly the bug being fixed`,
    );
  }
});

test("the anchor is REQUIRED — absence throws rather than defaulting", async () => {
  const facts = { name: "Example", path: "person", date: "2026-01-01" };

  // Omitted entirely.
  assert.throws(() => buildAdoptionString(facts), /conscienceVersion is required/);
  await assert.rejects(() => computeAdoptionHash(facts), /conscienceVersion is required/);

  // And every near-miss: a default would silently reinstate the bug, and a
  // truncated value pasted from a UI would hash cleanly while proving nothing.
  for (const bad of [
    undefined, null, "", "   ", 0, 1, {}, [],
    "b2b16b0049…",                              // truncated with an ellipsis
    ROW_0001_ANCHOR.slice(0, 63),               // one char short
    ROW_0001_ANCHOR + "a",                      // one char long
    ROW_0001_ANCHOR.toUpperCase(),              // wrong case
    " " + ROW_0001_ANCHOR,                      // untrimmed
  ]) {
    assert.throws(
      () => buildAdoptionString({ ...facts, conscienceVersion: bad }),
      /conscienceVersion is required/,
      `must reject ${JSON.stringify(bad)}`,
    );
  }

  assert.match(CONSCIENCE_VERSION_REQUIRED, /64-character lowercase hex/);
});

test("the browser module and the server mirror agree, anchor included", () => {
  for (const anchor of [ROW_0001_ANCHOR, FUTURE_ANCHOR]) {
    for (const row of LEDGER) {
      const facts = { name: row.name, path: row.path, date: row.date, conscienceVersion: anchor };
      assert.strictEqual(
        buildAdoptionString(facts),
        core.buildAdoptionString(facts),
        `the two implementations must build an identical string (${row.reference})`,
      );
    }
  }
  // The server mirror enforces the same requirement.
  assert.throws(
    () => core.buildAdoptionString({ name: "x", path: "person", date: "2026-01-01" }),
    /conscienceVersion is required/,
  );
});

test("the anchor has ONE definition and ONE import path", () => {
  // Defined only in the leaf. If either module re-exported it, a consumer could
  // reach it by two paths and the two could drift — the hazard this closes.
  assert.strictEqual(
    hash.CONSCIENCE_SHA256,
    undefined,
    "adoptionHash.js must not re-export the anchor",
  );
  assert.strictEqual(
    core.CONSCIENCE_SHA256,
    undefined,
    "adoptionCore.js must not re-export the anchor",
  );
  assert.strictEqual(hash.CONSCIENCE_VERSION_REQUIRED, undefined);
  assert.strictEqual(core.CONSCIENCE_VERSION_REQUIRED, undefined);

  // Exactly one `export const CONSCIENCE_SHA256` in the shipped source, so
  // revising the covenant text is a one-line edit and cannot half-land.
  const dirs = ["src", "api", "scripts"];
  const found = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name === "node_modules") continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) walk(full);
      else if (/\.(js|jsx|mjs)$/.test(e.name)) {
        if (/export const CONSCIENCE_SHA256/.test(fs.readFileSync(full, "utf8"))) {
          found.push(path.relative(REPO, full));
        }
      }
    }
  };
  for (const d of dirs) walk(path.join(REPO, d));
  assert.deepStrictEqual(
    found,
    ["src/lib/conscienceVersion.js"],
    "the anchor must be defined in exactly one file",
  );

  // And the leaf is a leaf: pure, no crypto, no local imports — which is what
  // lets it cross the src/ <-> api/ boundary safely.
  const leaf = read("src", "lib", "conscienceVersion.js");
  const code = leaf
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
  assert.ok(!/^\s*import\s/m.test(code), "the leaf must import nothing");
  assert.ok(!/crypto|createHash|subtle/.test(code), "the leaf must contain no crypto");
});

test("both modules enforce the SAME validator, over the full near-miss battery", () => {
  // One validator, reached through both builders. Asserted over every rejection
  // case so the two can never disagree about what a valid anchor is.
  const facts = { name: "Example", path: "person", date: "2026-01-01" };
  const bad = [
    undefined, null, "", "   ", 0, 1, {}, [], true,
    "b2b16b0049…",
    ROW_0001_ANCHOR.slice(0, 63),
    ROW_0001_ANCHOR + "a",
    ROW_0001_ANCHOR.toUpperCase(),
    " " + ROW_0001_ANCHOR,
  ];
  for (const v of bad) {
    for (const [label, build] of [
      ["adoptionHash.js", buildAdoptionString],
      ["adoptionCore.js", core.buildAdoptionString],
      ["the leaf itself", (f) => requireConscienceVersion(f.conscienceVersion)],
    ]) {
      assert.throws(
        () => build({ ...facts, conscienceVersion: v }),
        /conscienceVersion is required/,
        `${label} must reject ${JSON.stringify(v)}`,
      );
    }
  }
  // And both accept every valid anchor identically.
  for (const good of [ROW_0001_ANCHOR, FUTURE_ANCHOR, CONSCIENCE_SHA256]) {
    assert.strictEqual(
      buildAdoptionString({ ...facts, conscienceVersion: good }),
      core.buildAdoptionString({ ...facts, conscienceVersion: good }),
    );
  }
  assert.match(CONSCIENCE_VERSION_REQUIRED, /64-character lowercase hex/);
});

test("minting uses the current constant; verification never does", () => {
  // The ONE legitimate use of CONSCIENCE_SHA256 is minting a new adoption, in
  // createAdoptionIssue. Every verification path must take the anchor from the
  // record instead, or the bug returns at that call site.
  //
  // No verifier hashes inline any more: the curator, the register (WikiLedger)
  // and the verify page (ConsciencePortal) all delegate to recomputeRowHash in
  // src/lib/adoptionHash.js, which reads conscienceVersion from
  // row.conscience_version — the record's own anchor, never the constant. The
  // chain is verifier → recomputeRowHash(row) → row.conscience_version. Each
  // delegation is pinned below, together with the lib's use of the row's own
  // anchor, and every verifier is checked NOT to verify against the constant.
  // (The verify page still imports CONSCIENCE_SHA256, but only to DISPLAY a row's
  // conscience version when the row omits it — not to verify — which is why the
  // negative pattern below, keyed on "conscienceVersion: CONSCIENCE_SHA256", does
  // not match that `record.conscience_version || CONSCIENCE_SHA256` display use.)
  const coreSrc = read("api", "_lib", "adoptionCore.js");
  assert.match(
    coreSrc,
    /conscienceVersion:\s*CONSCIENCE_SHA256/,
    "the minting site must pass the current constant explicitly",
  );

  const verifiers = [
    ["src/wiki/ConsciencePortal.jsx", /recomputeRowHash\(match\)/],
    ["src/wiki/WikiLedger.jsx", /recomputeRowHash\(record\)/],
    ["scripts/curate-ledger.mjs", /await recomputeRowHash\(/],
    ["src/lib/adoptionHash.js", /conscienceVersion:\s*row\.conscience_version/],
  ];
  for (const [file, expected] of verifiers) {
    const src = read(...file.split("/"));
    assert.match(src, expected, `${file} must verify against the record's own anchor`);
    assert.ok(
      !/conscienceVersion:\s*CONSCIENCE_SHA256/.test(src),
      `${file} must not verify against the current constant`,
    );
  }

  // The constant still equals the live file today — it is the anchor new
  // adoptions are minted under, and this catches a hand-edit of one without the
  // other. (It is expected to CHANGE when the covenant text is revised; what
  // must stay true is that it matches the file.)
  const live = fs.readFileSync(path.join(REPO, "public", "api", "fragment.txt"));
  const actual = createHash("sha256").update(live).digest("hex");
  assert.strictEqual(
    CONSCIENCE_SHA256,
    actual,
    "CONSCIENCE_SHA256 must be the SHA-256 of public/api/fragment.txt",
  );
});

// ── Recipe A: the commitment hash and the per-row selector (v2.1) ──

test("commitment recipe — known-answer vector pins the recipe", async () => {
  const facts = {
    adopter_commitment: "sha256-salted:" + "a".repeat(64),
    path: "ai-system",
    date: "2026-10-24",
    conscienceVersion: "1".repeat(64),
  };
  assert.strictEqual(
    buildCommitmentString(facts),
    `UPD-ADOPT-COMMIT-v1|sha256-salted:${"a".repeat(64)}|ai-system|2026-10-24|${"1".repeat(64)}`,
  );
  assert.strictEqual(
    await computeCommitmentHash(facts),
    "79c93addf1fa3a876827cc120df91000ed78981cf8e3d1718fc2e2eaf8359155",
  );
});

test("commitment recipe requires a commitment and never a name", () => {
  assert.throws(
    () => buildCommitmentString({ path: "ai-system", date: "2026-10-24", conscienceVersion: "1".repeat(64) }),
    /adopter_commitment is required/,
  );
});

test("recipeFor — absent is legacy, the marker is commitment, anything else throws", () => {
  assert.strictEqual(recipeFor({}), "legacy");
  assert.strictEqual(recipeFor({ hash_recipe: undefined }), "legacy");
  assert.strictEqual(recipeFor({ hash_recipe: COMMITMENT_RECIPE }), "commitment");
  assert.throws(() => recipeFor({ hash_recipe: "A" }), /unknown adoption hash recipe/);
  assert.throws(() => recipeFor({ hash_recipe: "UPD-COVENANT-v1" }), /unknown adoption hash recipe/);
});

test("recomputeRowHash dispatches to the right recipe", async () => {
  const anchor = "1".repeat(64);
  const legacyRow = { name: "Example Adopter", path: "person", date: "2026-10-24", conscience_version: anchor };
  const commitRow = {
    hash_recipe: COMMITMENT_RECIPE,
    adopter_commitment: "sha256-salted:" + "a".repeat(64),
    path: "person", date: "2026-10-24", conscience_version: anchor,
  };
  assert.strictEqual(
    await recomputeRowHash(legacyRow),
    await computeAdoptionHash({ name: legacyRow.name, path: legacyRow.path, date: legacyRow.date, conscienceVersion: anchor }),
  );
  assert.strictEqual(
    await recomputeRowHash(commitRow),
    await computeCommitmentHash({ adopter_commitment: commitRow.adopter_commitment, path: commitRow.path, date: commitRow.date, conscienceVersion: anchor }),
  );
});

test("no collision — a legacy row and a commitment row with the same path/date/version hash differently", async () => {
  const anchor = "1".repeat(64);
  const legacy = await computeAdoptionHash({ name: "Example Adopter", path: "person", date: "2026-10-24", conscienceVersion: anchor });
  const commit = await computeCommitmentHash({ adopter_commitment: "sha256-salted:" + "a".repeat(64), path: "person", date: "2026-10-24", conscienceVersion: anchor });
  assert.notStrictEqual(legacy, commit);
});
