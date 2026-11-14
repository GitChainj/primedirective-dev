// The ledger and verify pages read opt-in displayed names LIVE (never a
// cached/built copy), sanitise them, and use ONE shared module for the
// "not verified" note and the info affordance. Source-level, like the other
// JSX-wiring guards.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (p) => fs.readFileSync(path.join(REPO, p), "utf8");
const NOTE = "Names are shown as given by adopters and are not verified by the Foundation.";

test("the not-verified note and the info affordance live in one shared module", () => {
  const shared = read("src/wiki/DisplayNameInfo.jsx");
  assert.ok(shared.includes(NOTE), "the shared module carries the note text");
  assert.ok(/export const NAMES_NOT_VERIFIED/.test(shared));
  assert.ok(/export function NameInfo/.test(shared));
  // Item 4: Escape closes, and blur closes only when focus leaves the control.
  assert.ok(/Escape/.test(shared) && /currentTarget\.contains\(e\.relatedTarget\)/.test(shared));
});

for (const [file, url] of [
  ["src/wiki/WikiLedger.jsx", "/api/adopter-names"],
  ["src/wiki/ConsciencePortal.jsx", "/api/adopter-name?ref="],
]) {
  test(`${file} reads names live, sanitises, uses the shared note, and fails open`, () => {
    const s = read(file);
    assert.ok(s.includes(url), `fetches ${url}`);
    assert.ok(s.includes("sanitizeDisplayName("), "sanitises the name before rendering");
    assert.ok(/from "\.\/DisplayNameInfo\.jsx"/.test(s), "imports the shared display-name module");
    assert.ok(s.includes("NAMES_NOT_VERIFIED"), "renders the shared note");
    assert.ok(!s.includes(NOTE), "does not duplicate the note text literally");
    assert.ok(/\.catch\(/.test(s), "the name fetch fails open");
  });
}

test("the ledger shows the per-name icon; the verify page shows the note only (item 8)", () => {
  const ledger = read("src/wiki/WikiLedger.jsx");
  const verify = read("src/wiki/ConsciencePortal.jsx");
  assert.ok(/<NameInfo\s*\/>/.test(ledger), "ledger renders the NameInfo icon per row");
  assert.ok(!/<NameInfo/.test(verify), "verify page drops the icon (one name, redundant)");
  assert.ok(verify.includes("NAMES_NOT_VERIFIED"), "verify page keeps the note line");
});
