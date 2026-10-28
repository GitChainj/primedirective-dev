// C10: adopterDisplay decides how a row identifies itself — a name for legacy /
// ai-system rows, the reference + commitment for a v2.1 commitment row.

import test from "node:test";
import assert from "node:assert";

import { adopterDisplay, COMMITMENT_LABEL } from "../src/lib/adopterDisplay.js";

test("a name row (legacy / ai-system) shows its name, no commitment", () => {
  const d = adopterDisplay({ name: "John Strand", reference: "UPD-2026-0001", adopter_commitment: null });
  assert.strictEqual(d.kind, "name");
  assert.strictEqual(d.headline, "John Strand");
  assert.strictEqual(d.commitment, null);
});

test("a commitment row shows the reference as headline and the commitment value", () => {
  const commitment = "sha256-salted:" + "a".repeat(64);
  const d = adopterDisplay({ name: null, reference: "UPD-2026-0101", adopter_commitment: commitment });
  assert.strictEqual(d.kind, "commitment");
  assert.strictEqual(d.headline, "UPD-2026-0101");
  assert.strictEqual(d.commitment, commitment);
});

test("a row with neither name nor commitment → commitment kind, empty headline, null commitment", () => {
  const d = adopterDisplay({});
  assert.strictEqual(d.kind, "commitment");
  assert.strictEqual(d.headline, "");
  assert.strictEqual(d.commitment, null);
});

test("the label constant is exported", () => {
  assert.strictEqual(COMMITMENT_LABEL, "Adopter commitment");
});
