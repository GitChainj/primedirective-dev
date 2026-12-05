// The Mark's scope wording (Governing Regulations §4.6 and §4.7).
// Plan: ~/Stewards-Desk/plans/mark-scope-plan.md.
//
// Commit 1: the single source (src/lib/markScope.js) is checked word for word
// against the vendored Revision 2, and the link's anchor is checked to exist.
// The surface guard below gains one entry in each of commits 2–6.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { DISCLAIMER_FULL, SHORT_FORM, SCOPE_URL, SCOPE_LINK_TEXT } from "../src/lib/markScope.js";
import { renderRegulations } from "../src/lib/regulationsMarkdown.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const REV2 = read("src", "legal", "governing-regulations-rev2.md");
const lines = REV2.split("\n");

// The blockquote that follows the paragraph opening with `marker`.
function quoteAfter(marker) {
  const i = lines.findIndex((l) => l.startsWith(marker));
  assert.ok(i >= 0, `${marker} is in Revision 2`);
  const q = lines.slice(i + 1).find((l) => l.startsWith("> "));
  assert.ok(q, `a blockquote follows ${marker}`);
  return q;
}

test("(a) DISCLAIMER_FULL is the §4.6 blockquote, with only the > prefix removed", () => {
  assert.strictEqual(DISCLAIMER_FULL, quoteAfter("4.6 ").slice(2));
});

test("(b) SHORT_FORM + space + the link text is the §4.7 blockquote, with the > prefix and the ** removed", () => {
  const q = quoteAfter("4.7 ");
  assert.ok(q.endsWith(" **Full scope and limits →**"), "the source bolds the link text");
  assert.strictEqual(`${SHORT_FORM} ${SCOPE_LINK_TEXT}`, q.slice(2).replace(/\*\*/g, ""));
  assert.strictEqual(SCOPE_LINK_TEXT, "Full scope and limits →");
});

test("(c) SCOPE_URL is exactly the www Regulations page, section 3", () => {
  assert.strictEqual(SCOPE_URL, "https://www.primedirective.dev/governing-regulations#s3");
});

test("(d) the Regulations renderer gives section 3, 'What the Mark certifies', the id s3, so the anchor exists", () => {
  const s3 = renderRegulations(REV2).blocks.find((b) => b.type === "heading" && b.id === "s3");
  assert.ok(s3, "an s3 anchor");
  assert.strictEqual(s3.number, 3);
  assert.strictEqual(s3.title, "What the Mark certifies");
});

test("MarkScope takes all its words from markScope.js, and its link is a plain visible <a>", () => {
  const src = read("src", "MarkScope.jsx");
  assert.match(src, /import \{ DISCLAIMER_FULL, SHORT_FORM, SCOPE_URL, SCOPE_LINK_TEXT \} from "\.\/lib\/markScope\.js";/);
  assert.match(src, /\{SHORT_FORM\} <a href=\{SCOPE_URL\}>\{SCOPE_LINK_TEXT\}<\/a>/);
  assert.ok(!/title=|onMouseEnter|onMouseOver|<details|<summary|aria-hidden|display:\s*none/.test(src),
    "§4.7(a): not a tooltip, hover state or collapsed panel");
  assert.ok(!/certifies that/.test(src), "no copy of the wording in the component");
});

// ── The surface guard: each file maps to the variant it must use ──
// JSX can't be rendered under node --test, so the source check is the
// regression guard; one entry is added in each of commits 2–6.
const SURFACES = [
  ["src/wiki/ConsciencePortal.jsx", "full"],      // commit 2: /verify
  // ["src/CertificationLicence.jsx", "full"],        commit 3
  // ["src/TermsOfUse.jsx", "full"],                  commit 4
  // ["src/wiki/WikiPlatformRule.jsx", "full"],       commit 4
  // ["src/Adopt.jsx", "short"],                      commit 5
  // ["src/AdoptConfirm.jsx", "short"],               commit 5
  // ["api/_lib/email.js", "markScope.js"],           commit 6
];

test("/verify shows the full disclaimer once, for every result state, under the results and above the explainer", () => {
  const src = read("src", "wiki", "ConsciencePortal.jsx");
  assert.strictEqual(src.split("<MarkScope").length - 1, 1, "one disclaimer, not one per panel");
  const at = src.indexOf('<MarkScope variant="full" />');
  const guard = src.slice(src.lastIndexOf("{(state ===", at), at);
  for (const s of ['state === "verified"', 'state === "mismatch"', 'state === "attestation"', 'state === "discovery"']) {
    assert.ok(guard.includes(s), `shown for ${s}`);
  }
  assert.ok(guard.includes('discovery.overall !== "not_found"'), "not when a domain has published nothing");
  for (const s of ['"idle"', '"checking"', '"notfound"', '"error"']) assert.ok(!guard.includes(s), `not for ${s}`);
  assert.ok(at > src.indexOf('{state === "error" && ('), "under the result panels");
  assert.ok(at < src.indexOf('<section className="cp-machine"'), "above the explainer");
});

test("each listed surface imports MarkScope and uses the listed variant", () => {
  for (const [file, variant] of SURFACES) {
    const src = read(file);
    if (variant === "markScope.js") {
      assert.match(src, /from ["']\.\.\/\.\.\/src\/lib\/markScope\.js["']/, `${file} imports markScope.js`);
      continue;
    }
    assert.match(src, /import MarkScope from ["'][./]*MarkScope\.jsx["'];/, `${file} imports MarkScope`);
    assert.ok(src.includes(`<MarkScope variant="${variant}" />`), `${file} uses variant="${variant}"`);
  }
});
