// /legal: the index of dated legal versions.
// Plan: ~/Stewards-Desk/plans/legal-index-plan.md, §7.
//
// Commit 1 adds test 6 for the four new snapshots: each is frozen, byte for
// byte. Each preserves its version's LAST published state on origin/main — the
// text as it stood when it was replaced — rendered in the primedirective.dev
// chrome exactly as the existing snapshots were, with the Google Fonts @import
// line removed (decision 2). The three earlier snapshots stay pinned in
// test/no-third-party-fonts.test.js. Tests 1–3 and 5 follow in commit 2.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");

// file → [sha256, the origin/main commit whose state it preserves]
const NEW_SNAPSHOTS = {
  "public/legal/terms-2026-06-27.html": ["91b102ac16e3dc0efb8b21bafd8a82bd30fdfd5dd84e818e606769d6eee60b39", "ad44c57"],
  "public/legal/privacy-2026-06-27.html": ["2ec567b949c8683767b9dfd183734d1696655abea2dbd56799eef9ed1aa5982d", "ad44c57"],
  "public/legal/privacy-2026-10-13.html": ["eee1445e36b76799d3b29b1b6db2df1188f07c8c97d011607393dc225aecae9c", "ed5f5de"],
  "public/legal/certification-licence-2026-06-27.html": ["56bdbffba49c872b213aec96fca8d95ed64a9a5874457e469213d98bfc33f601", "ed5f5de"],
};

test("6. the four new snapshots are frozen, byte for byte", () => {
  for (const [file, [sha]] of Object.entries(NEW_SNAPSHOTS)) {
    const buf = fs.readFileSync(path.join(REPO, file));
    assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), sha, `${file} is frozen`);
  }
});

test("6. the new snapshots load no web font, and keep the archive head", () => {
  for (const file of Object.keys(NEW_SNAPSHOTS)) {
    const html = fs.readFileSync(path.join(REPO, file), "utf8");
    assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com|@import/.test(html), `${file}: no Google Fonts line`);
    assert.match(html, /<meta name="robots" content="noindex,follow">/);
    assert.match(html, /<meta name="description" content="Archived, superseded [^"]+\. Preserved for reference; not in force\.">/);
    assert.match(html, /<strong>Superseded version\.<\/strong>/);
  }
});
