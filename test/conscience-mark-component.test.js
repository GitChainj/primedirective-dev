// src/ConscienceMark.jsx and the navy colourway.
//
// The colourway (approved 2026-12-06, after the designer's own November navy
// version): every gold shape and field turns navy #0A1628; the 11 white
// CONSCIENCE™ shapes stay white. The component draws the square on every page
// and offers the square and the centre strip, each "On navy", "Transparent (for
// dark backgrounds)" and "Navy (for light backgrounds)". JSX can't be rendered
// under node --test, so the component is checked by its source.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { injectMark, GOLD, NAVY, COLOURS } from "../src/lib/conscienceMark.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const ART = {
  square: read("src", "assets", "conscience-mark", "conscience-mark-square.svg"),
  strip: read("src", "assets", "conscience-mark", "conscience-mark-strip.svg"),
};
const FIELDS = { label: "ADOPTER", name: "Jane Doe", consented: true, date: "6 December 2026", reference: "UPD-2026-0001", uid: "c" };
const count = (s, re) => (s.match(re) || []).length;

test("navy: no gold left, exactly the 11 white CONSCIENCE™ shapes, and every field navy", () => {
  assert.strictEqual(GOLD, "#D4A853");
  assert.strictEqual(NAVY, "#0A1628");
  assert.deepStrictEqual(COLOURS, ["gold", "navy"]);
  for (const format of ["square", "strip"]) {
    const gold = injectMark(ART[format], { format, ...FIELDS });
    const navy = injectMark(ART[format], { format, ...FIELDS, colour: "navy" });
    assert.strictEqual(count(navy, /#D4A853/gi), 0, `${format}: no gold left`);
    assert.strictEqual(count(navy, /fill="#FFFFFF"/gi), 11, `${format}: the 11 white shapes stay`);
    assert.strictEqual(count(gold, /fill="#FFFFFF"/gi), 11, `${format}: the gold version has the same 11`);
    // Every gold fill in the gold version is navy in the navy version, one for one.
    assert.strictEqual(count(navy, /fill="#0A1628"/g), count(gold, /fill="#D4A853"/gi), `${format}: one for one`);
    const fields = [...navy.matchAll(/<text data-field="(\w+)"[^>]*fill="([^"]+)"/g)];
    assert.deepStrictEqual(fields.map((m) => m[1]), ["label", "name", "date", "ref"]);
    for (const m of fields) assert.strictEqual(m[2], NAVY, `${format} ${m[1]} is navy`);
    // The text is the same; only the colour changes.
    assert.strictEqual(navy.replace(/#0A1628/g, GOLD), gold);
  }
  assert.throws(() => injectMark(ART.square, { format: "square", ...FIELDS, colour: "black" }), /colour must be gold or navy/);
});

const src = read("src", "ConscienceMark.jsx");

test("the component draws from the vendored artwork through the one injector, square on the page", () => {
  assert.match(src, /import \{ injectMark, NAVY \} from "\.\/lib\/conscienceMark\.js";/);
  assert.match(src, /import markSquare from "\.\/assets\/conscience-mark\/conscience-mark-square\.svg\?raw";/);
  assert.match(src, /import markStrip from "\.\/assets\/conscience-mark\/conscience-mark-strip\.svg\?raw";/);
  assert.match(src, /injectMark\(ART\.square, \{ format: "square", \.\.\.fields, uid: `\$\{uid\}d` \}\)/, "the page shows the square");
  assert.match(src, /const svg = injectMark\(ART\[format\], \{ format, label, name, consented, date, reference, colour, uid \}\);/, "the PNG uses the same injector");
  for (const gone of ["assets/seals", "personalisedSeal", "injectSeal", "PARCHMENT", "orientation", "kind ="]) {
    assert.ok(!src.includes(gone), `no ${gone}`);
  }
  assert.ok(!/seal/i.test(src), "no Seal naming for the Mark");
});

test("the name is passed through only with consent, defaulting to no consent", () => {
  assert.match(src, /consented = false,/, "no consent unless the caller says so");
  assert.match(src, /consented: consented === true/);
});

test("downloads: the square and the centre strip, each in the three approved versions", () => {
  const formats = /DOWNLOAD_FORMATS = Object\.freeze\(\[([\s\S]*?)\]\);/.exec(src)[1];
  assert.deepStrictEqual([...formats.matchAll(/format: "(\w+)", label: "([^"]+)"/g)].map((m) => [m[1], m[2]]),
    [["square", "Square"], ["strip", "Horizontal"]]);
  const versions = /DOWNLOAD_VERSIONS = Object\.freeze\(\[([\s\S]*?)\]\);/.exec(src)[1];
  assert.deepStrictEqual([...versions.matchAll(/id: "([\w-]+)", label: "([^"]+)", colour: "(\w+)", background: (\w+)/g)]
    .map((m) => m.slice(1)), [
    ["on-navy", "On navy", "gold", "NAVY"],
    ["transparent", "Transparent (for dark backgrounds)", "gold", "null"],
    ["navy", "Navy (for light backgrounds)", "navy", "null"],
  ]);
  assert.match(src, /return `\$\{refPrefix\(reference\)\}-conscience-mark-\$\{format\}-\$\{version\}\.png`;/);
});

test("the preview helper is the approved line", () => {
  assert.match(src, /export const PREVIEW_HELPER = "This is how your name will appear on your Conscience Mark\. You can adjust it above\.";/);
});

test("no caller still passes the retired props or calls the retired export", () => {
  for (const f of ["src/Adopt.jsx", "src/AdoptConfirm.jsx", "src/wiki/ConsciencePortal.jsx"]) {
    const s = read(f);
    for (const m of s.matchAll(/<ConscienceMark\b([\s\S]*?)\/>/g)) {
      assert.ok(!/\bkind=|\borientation=/.test(m[1]), `${f}: no kind/orientation`);
      assert.match(m[1], /label=(?:"ADOPTER"|\{markLabel\}|\{markLabelFromRow\(record\)\})/, `${f}: a label, from the shared function where it can vary`);
      assert.match(m[1], /consented=\{/, `${f}: consent passed explicitly`);
    }
    assert.ok(!s.includes("renderSealPngBlob"), `${f}: renderMarkPngBlob only`);
  }
});
