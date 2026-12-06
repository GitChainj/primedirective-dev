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
  // The full variant takes the surrounding body text style; only the short one is quiet.
  assert.match(src, /\.mark-scope\.full \{ margin: 0 0 1\.1rem; \}/);
  const short = /\.mark-scope\.short \{([^}]*)\}/.exec(src)[1];
  assert.match(short, /font-size: 0\.85rem;/);
  assert.ok(!/\.mark-scope \{/.test(src), "no base rule that would shrink the full variant");
});

// ── The surface guard: each file maps to the variant it must use ──
// JSX can't be rendered under node --test, so the source check is the
// regression guard; one entry is added in each of commits 2–6.
const SURFACES = [
  ["src/wiki/ConsciencePortal.jsx", "full"],      // commit 2: /verify
  ["src/CertificationLicence.jsx", "full"],       // commit 3: Licence §1
  ["src/TermsOfUse.jsx", "full"],                 // commit 4: Terms §3
  ["src/wiki/WikiPlatformRule.jsx", "full"],      // commit 4: "The two marks"
  ["src/Adopt.jsx", "short"],                     // commit 5: success, preview, re-download
  ["src/AdoptConfirm.jsx", "short"],              // commit 5: the issued Mark(s)
  ["src/Organizations.jsx", "short"],             // the Mark swap: the example Mark
  ["api/_lib/email.js", "markScope.js"],          // commit 6: the welcome email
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

test("Licence §1 is the §4.6 disclaimer plus the approved sentence; the old §1.1 and §1.2 are gone", () => {
  const src = read("src", "CertificationLicence.jsx");
  const start = src.indexOf('<h2 className="tou-h2">1. The Certification</h2>');
  const end = src.indexOf('<hr className="tou-divider" />', start);
  const s1 = src.slice(start, end).replace(/\{" "\}/g, " ").replace(/\s+/g, " ");
  assert.ok(s1.includes('<MarkScope variant="full" />'));
  assert.ok(s1.includes(
    'What the Mark certifies, and what it does not, is defined in the <a href="https://www.primedirective.dev/governing-regulations" className="tou-link">Governing Regulations of the UPD Certified AI Conscience Mark</a>, which prevail over this agreement on that question.'),
    "the approved sentence, with the Regulations title as the link");
  assert.ok(s1.indexOf("<MarkScope") < s1.indexOf("What the Mark certifies"), "disclaimer first, then the sentence");
  for (const gone of ["1.1 What It Certifies", "1.2 What It Does Not Certify", "Section 1.1"]) {
    assert.ok(!src.includes(gone), `${gone} removed`);
  }
  assert.match(src, /const LAST_UPDATED = "11 November 2026";/, "LAST_UPDATED waits for the launch-date commit");
});

test("Terms §3 carries the full disclaimer under its opening line; LAST_UPDATED waits for launch", () => {
  const src = read("src", "TermsOfUse.jsx");
  const s3 = src.indexOf('<h2 className="tou-h2">3. Using the Marks</h2>');
  const at = src.indexOf('<MarkScope variant="full" />');
  assert.strictEqual(src.split("<MarkScope").length - 1, 1, "once");
  assert.ok(at > src.indexOf("Certification Licence Agreement</a>.", s3), "after §3's opening line");
  assert.ok(at < src.indexOf("3.1 When You May Use the Marks"), "before §3.1");
  assert.ok(src.includes(`const LAST_UPDATED = "`), "LAST_UPDATED is still present, unchanged here");
});

test("the Platform Rule page: the full disclaimer under the two cards, and the approved Operator wording", () => {
  const src = read("src", "wiki", "WikiPlatformRule.jsx");
  const flat = src.replace(/\s+/g, " ");
  assert.ok(flat.includes("Means the organisation has declared that every deployment carries the Conscience."));
  assert.ok(!flat.includes("Means every deployment carries the Conscience"), "the old wording is gone");
  assert.strictEqual(src.split("<MarkScope").length - 1, 1, "once");
  const at = src.indexOf('<MarkScope variant="full" />');
  assert.ok(at > src.indexOf("The Conscience Mark (Operator)"), "under both cards");
  assert.ok(at < src.indexOf('<h2 className="wiki-pr-section-title">The Platform Rule</h2>'), "within \"The two marks\"");
});

test("/adopt: the short form under the success Mark (both modes) and the live preview; none where no Mark is shown", () => {
  const src = read("src", "Adopt.jsx");
  assert.strictEqual(src.split('<MarkScope variant="short" />').length - 1, 2, "two surfaces, one each");
  assert.ok(!src.includes('variant="full"'));
  // Success: directly after the ConscienceMark whose mode is interactive OR display.
  const mode = src.indexOf('mode={serverDate ? "interactive" : "display"}');
  assert.match(src.slice(mode), /^mode=\{serverDate \? "interactive" : "display"\}\s*\/>\s*\{\/\*[^]*?\*\/\}\s*<MarkScope variant="short" \/>/);
  // Preview: inside SealPreview, after its Mark.
  const preview = src.slice(src.indexOf("function SealPreview"), src.indexOf("function CheckEmailPanel"));
  assert.match(preview, /reference=\{placeholderReference\(\)\}\s*\/>\s*<MarkScope variant="short" \/>/);
  // Re-download: no Mark is shown there any more, so no short form.
  const already = src.slice(src.indexOf("function AlreadyAdoptedBlock"), src.indexOf("/* ===== Main component ===== */"));
  assert.ok(!already.includes("<MarkScope") && !already.includes("<ConscienceMark"));
});

test("/organizations: the short form under its example Mark", () => {
  const src = read("src", "Organizations.jsx");
  assert.strictEqual(src.split('<MarkScope variant="short" />').length - 1, 1);
  assert.ok(src.indexOf('<MarkScope variant="short" />') > src.indexOf("<ConscienceMark"));
});

test("/adopt/confirm: the short form once, after the certificate(s), before the salt panel", () => {
  const src = read("src", "AdoptConfirm.jsx");
  assert.strictEqual(src.split("<MarkScope").length - 1, 1, "once, even with an organisation's second Mark");
  const at = src.indexOf('<MarkScope variant="short" />');
  assert.ok(at > src.lastIndexOf("<ConscienceMark"), "after the last Mark on the page");
  assert.ok(at < src.indexOf("{result.already_confirmed && ("), "before the second-opening and salt panels");
  assert.ok(at < src.indexOf("{showSaltPanel(result) && ("));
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
