// Gate 3 item 14: the public Governing Regulations page.
// Plan: ~/Stewards-Desk/plans/governing-regulations-plan.md, §6.
//
// Commit 1 adds tests 1–5: the frozen Revision 2 text and its renderer. The
// page, its routes and test 6 follow in commit 2; test 7 in the launch-date
// commit.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { renderRegulations, parseInline, runsText } from "../src/lib/regulationsMarkdown.js";

const REPO = path.resolve(import.meta.dirname, "..");
const REV2 = path.join(REPO, "src", "legal", "governing-regulations-rev2.md");
const source = fs.readFileSync(REV2, "utf8");

// The approved Revision 2 as amended 2026-12-05 (§6.6 and §9.5): the canonical
// file's hash and size when commit 1 was made. Never edit the vendored file; a
// Revision 3 is added beside it as -rev3.md.
const REV2_SHA256 = "9fc8746fe00092cd9bcc12bfc6bfbd9c7ae385967a5fe035ef4e1c66f45a099a";
const REV2_BYTES = 21448;

const SECTION_TITLES = [
  "Purpose and status",
  "Definitions",
  "What the Mark certifies",
  "What the Mark does not certify",
  "Who may use the Mark",
  "Term, lapse, withdrawal, revocation and forfeiture",
  "Conditions of use",
  "Monitoring, and the limits of monitoring",
  "Suspension and withdrawal of the right to use the Mark",
  "Disputes",
  "No fee",
  "Amendment, and what may not be amended",
  "Publication",
];

// ── 1. The text is frozen ──

test("1. the vendored text is byte-for-byte the approved Revision 2, and its header line reads Revision 2", () => {
  const buf = fs.readFileSync(REV2);
  assert.strictEqual(buf.length, REV2_BYTES);
  assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), REV2_SHA256);
  assert.strictEqual(source.split("\n")[2], "**Issued by the Universal Primary Directive Foundation · Revision 2**");
  const doc = renderRegulations(source);
  assert.strictEqual(doc.title, "Governing Regulations of the UPD Certified AI Conscience Mark");
  assert.strictEqual(runsText(doc.blocks[0].runs), "Issued by the Universal Primary Directive Foundation · Revision 2");
});

// ── 2. The renderer covers the whole text ──

test("2. Revision 2 renders as 13 sections, titled in order, with anchors s1–s13", () => {
  const doc = renderRegulations(source);
  const headings = doc.blocks.filter((b) => b.type === "heading");
  assert.deepStrictEqual(headings.map((h) => h.number), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepStrictEqual(headings.map((h) => h.title), SECTION_TITLES);
  assert.deepStrictEqual(headings.map((h) => h.id), SECTION_TITLES.map((_, i) => `s${i + 1}`));
});

test("2. the three blockquotes are present word for word: the §4.6 disclaimer, the §4.7 short form, the §5.3 Platform Rule", () => {
  const quotes = renderRegulations(source).blocks.filter((b) => b.type === "quote").map((b) => runsText(b.runs));
  assert.deepStrictEqual(quotes, [
    "UPD Certified AI Conscience certifies that the named party made the UPD public commitment on the stated date, as recorded on the public ledger where anyone can verify it, as defined in the published Governing Regulations. Where the adopter is an AI system, it also certifies that the system proved control of its own key. It certifies nothing further. It does not test or certify the safety, performance or behaviour of any AI system; it is not a conformity assessment under the EU AI Act, and not a certification under Article 42 GDPR.",
    "UPD Certified AI Conscience certifies that the named party made the UPD public commitment on the stated date, as recorded on the public ledger. It assesses no AI system. Full scope and limits →",
    "Adoption is binary. The organisation declares that the Directive applies to every AI deployment it operates — consumer, enterprise, government, defence, internal and research alike. There are no carve-outs, no exceptions and no tiers in which some deployments carry the Directive and others do not.",
  ]);
  const shortForm = renderRegulations(source).blocks.filter((b) => b.type === "quote")[1];
  assert.deepStrictEqual(shortForm.runs.at(-1), { text: "Full scope and limits →", bold: true, italic: false });
});

test("2. the §3.1 list and the §9.1 (a)–(h) lines keep their shape", () => {
  const blocks = renderRegulations(source).blocks;
  const lists = blocks.filter((b) => b.type === "list");
  assert.strictEqual(lists.length, 1);
  assert.deepStrictEqual(lists[0].items.map(runsText), [
    "that the named party made the Commitment;",
    "the date on which it did so; and",
    "that the Commitment is recorded on the public ledger, where anyone can verify it.",
  ]);
  const lettered = blocks.filter((b) => b.type === "paragraph" && /^\([a-h]\) /.test(runsText(b.runs)));
  assert.deepStrictEqual(lettered.map((b) => runsText(b.runs).slice(0, 3)),
    ["(a)", "(b)", "(a)", "(b)", "(c)", "(d)", "(e)", "(f)", "(g)", "(h)"], "§4.7 (a)–(b), then §9.1 (a)–(h), each its own paragraph");
});

// ── 3. The renderer loses no text ──

test("3. the rendered text equals the source with only the markdown markers removed", () => {
  const doc = renderRegulations(source);
  const rendered = [doc.title];
  for (const b of doc.blocks) {
    if (b.type === "divider") continue;
    if (b.type === "heading") rendered.push(`${b.number} · ${b.title}`);
    else if (b.type === "list") rendered.push(...b.items.map(runsText));
    else rendered.push(runsText(b.runs));
  }
  const expected = source.split("\n")
    .filter((l) => l.trim() !== "" && l !== "---")
    .map((l) => l.replace(/^#{1,2} /, "").replace(/^> /, "").replace(/^\d+\. /, "").replace(/\*/g, ""));
  assert.deepStrictEqual(rendered, expected);
});

// ── 4. The renderer fails closed ──

test("4. an unknown construct throws rather than rendering wrongly", () => {
  const doc = (body) => `# Title\n\n${body}\n`;
  const bad = {
    "a ### heading": "### Subsection",
    "a table row": "| a | b |",
    "a bullet list": "- item",
    "a star bullet": "* item",
    "a code fence": "```",
    "an HTML block": "<div>x</div>",
    "inline code": "Some `code` here.",
    "a link": "See [the Terms](/terms).",
    "unbalanced bold": "This is **not closed.",
    "unbalanced italic": "This is *not closed.",
    "lines that run together": "First line\nSecond line",
    "a list that does not count from 1": "2. two\n3. three",
    "a section out of order": "## 2 · Second",
    "a heading without the n · form": "## Purpose",
    "leading whitespace": "  indented",
  };
  for (const [what, body] of Object.entries(bad)) {
    assert.throws(() => renderRegulations(doc(body)), /regulationsMarkdown/, what);
  }
  assert.throws(() => renderRegulations("No title\n"), /regulationsMarkdown/, "no # title");
  assert.doesNotThrow(() => renderRegulations(doc("## 1 · One\n\nA paragraph.\n\n---")));
});

// ── 5. Renderer escaping ──

test("5. <, > and & come out as text, and the data model holds no HTML", () => {
  const doc = renderRegulations("# T\n\nA <b>tag</b> & an &amp; entity, 1 < 2 > 0.\n\n> Quoted <script>x</script> & more\n");
  assert.deepStrictEqual(doc.blocks[0].runs, [{ text: "A <b>tag</b> & an &amp; entity, 1 < 2 > 0.", bold: false, italic: false }]);
  assert.deepStrictEqual(doc.blocks[1].runs, [{ text: "Quoted <script>x</script> & more", bold: false, italic: false }]);
  // Every leaf is a string, number or boolean under a fixed set of keys: no
  // field carries markup to be injected.
  const KEYS = new Set(["title", "blocks", "type", "number", "id", "runs", "items", "text", "bold", "italic"]);
  const walk = (v) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === "object") return Object.entries(v).forEach(([k, x]) => { assert.ok(KEYS.has(k), `unexpected key ${k}`); walk(x); });
    assert.ok(["string", "number", "boolean"].includes(typeof v));
  };
  walk(renderRegulations(source));
  assert.deepStrictEqual(parseInline("**a** *b* c"), [
    { text: "a", bold: true, italic: false },
    { text: " ", bold: false, italic: false },
    { text: "b", bold: false, italic: true },
    { text: " c", bold: false, italic: false },
  ]);
});
