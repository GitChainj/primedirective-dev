// src/lib/conscienceMark.js — the Conscience Mark's live fields, on the
// designer's square and centre strip.
//
// Pins: the four placeholders are replaced and none remains; the label is
// ADOPTER or OPERATOR only; the name is drawn ONLY with the adopter's display
// consent (exactly true) and a non-blank name — otherwise its line is omitted
// and no placeholder text remains; date and reference read "LABEL: value" in the
// site's existing date format, uppercased; every line fits its box by measured
// width (the longest month, the longest reference, a long name, a non-Latin
// name), shrinking rather than truncating; values are escaped; ids are scoped.
// And src/lib/markMetrics.js is current with the self-hosted fonts.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { injectMark, measure, MARK_LABELS, FORMATS, spacingAt, textBox } from "../src/lib/conscienceMark.js";
import { buildMetrics, renderModule } from "../scripts/mark-metrics.mjs";

const REPO = path.resolve(import.meta.dirname, "..");
const ART = {
  square: fs.readFileSync(path.join(REPO, "src/assets/conscience-mark/conscience-mark-square.svg"), "utf8"),
  strip: fs.readFileSync(path.join(REPO, "src/assets/conscience-mark/conscience-mark-strip.svg"), "utf8"),
};
// The boxes the lines must fit: the square's 640, the strip's guide rect.
const BOX = { square: 640, strip: 521.46 };
// Every designer placeholder is a <text transform="matrix(…)">; injected lines
// use x/y and never a transform, so none of these may remain.
const PLACEHOLDERS = ["ADOPTER NAME", "ADOPTION DATE:<", "VERIFICATION REF:<", "<text transform="];

// The site's existing long date (AdoptConfirm / Adopt / ConsciencePortal).
const siteDate = (iso) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" })
  .format(new Date(`${iso}T00:00:00`));

const BASE = { label: "ADOPTER", name: "Jane Doe", consented: true, date: siteDate("2026-12-06"), reference: "UPD-2026-0001", uid: "t" };
const fill = (format, over = {}) => injectMark(ART[format], { ...BASE, format, ...over });

// Every injected line: field, y, size, letter spacing, font, and its text lines.
function lines(svg) {
  return [...svg.matchAll(/<text data-field="(\w+)" x="[\d.]+" y="([\d.]+)"[^>]*font-family="([^"]+)"[^>]*font-size="([\d.]+)" letter-spacing="([\d.]+)">(.*?)<\/text>/g)]
    .map((m) => ({
      field: m[1], y: +m[2], font: m[3].startsWith("Gelasio") ? "Gelasio-Bold" : "IBMPlexMono-Bold",
      size: +m[4], ls: +m[5],
      texts: (m[6].includes("<tspan") ? [...m[6].matchAll(/<tspan[^>]*>(.*?)<\/tspan>/g)].map((t) => t[1]) : [m[6]])
        .map((t) => t.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"')),
    }));
}
const field = (svg, f) => lines(svg).find((l) => l.field === f);
const fitsBox = (format, svg) => {
  for (const l of lines(svg)) {
    for (const t of l.texts) {
      const w = measure(t, l.font, l.size, l.ls);
      assert.ok(w <= BOX[format] + 0.01, `${format} ${l.field} "${t}" is ${w.toFixed(1)} wide in a ${BOX[format]} box`);
    }
  }
};

test("src/lib/markMetrics.js is current with the self-hosted fonts", () => {
  assert.strictEqual(fs.readFileSync(path.join(REPO, "src/lib/markMetrics.js"), "utf8"), renderModule(buildMetrics()));
});

test("every placeholder is replaced, on both formats, and the four fields are drawn", () => {
  for (const format of ["square", "strip"]) {
    const svg = fill(format);
    for (const p of PLACEHOLDERS) assert.ok(!svg.includes(p), `${format}: "${p}" remains`);
    assert.deepStrictEqual(lines(svg).map((l) => l.field), ["label", "name", "date", "ref"], format);
    assert.deepStrictEqual(field(svg, "label").texts, ["ADOPTER"]);
    assert.deepStrictEqual(field(svg, "name").texts, ["JANE DOE"]);
    assert.deepStrictEqual(field(svg, "date").texts, ["ADOPTION DATE: 6 DECEMBER 2026"]);
    assert.deepStrictEqual(field(svg, "ref").texts, ["VERIFICATION REF: UPD-2026-0001"]);
    assert.ok(svg.includes(`viewBox="${FORMATS[format].viewBox}"`));
  }
});

test("the label is ADOPTER or OPERATOR, and nothing else", () => {
  assert.deepStrictEqual(MARK_LABELS, ["ADOPTER", "OPERATOR"]);
  for (const format of ["square", "strip"]) {
    assert.deepStrictEqual(field(fill(format, { label: "OPERATOR" }), "label").texts, ["OPERATOR"]);
    for (const bad of ["adopter", "Operator", "VERIFIED", "", undefined]) {
      assert.throws(() => fill(format, { label: bad }), /label must be ADOPTER or OPERATOR/, String(bad));
    }
  }
  assert.throws(() => injectMark(ART.square, { ...BASE, format: "corner" }), /format must be square or strip/);
  assert.throws(() => injectMark(ART.strip, { ...BASE, format: "square" }), /not the square/);
});

test("the name is drawn only with display consent: no consent, or no name, omits the line and leaves no placeholder", () => {
  for (const format of ["square", "strip"]) {
    for (const over of [
      { consented: false }, { consented: undefined }, { consented: "true" }, { consented: 1 },
      { consented: true, name: "" }, { consented: true, name: "   " }, { consented: true, name: null },
    ]) {
      const svg = fill(format, over);
      assert.ok(!field(svg, "name"), `${format} ${JSON.stringify(over)}: no name line`);
      assert.ok(!svg.includes("JANE DOE") && !svg.includes("Jane Doe"), "the name never appears");
      for (const p of PLACEHOLDERS) assert.ok(!svg.includes(p), `${format}: "${p}" remains`);
      assert.deepStrictEqual(lines(svg).map((l) => l.field), ["label", "date", "ref"]);
    }
    assert.deepStrictEqual(field(fill(format, { consented: true }), "name").texts, ["JANE DOE"]);
  }
});

test("square, no name: the date takes the name's line, so no empty gap is left", () => {
  const withName = fill("square");
  const without = fill("square", { consented: false });
  assert.strictEqual(field(without, "date").y, Math.round(field(withName, "name").y * 100) / 100);
  const gap = field(withName, "ref").y - field(withName, "date").y;
  assert.ok(Math.abs(field(without, "ref").y - field(without, "date").y - gap) < 0.02, "date→ref spacing kept");
});

test("strip: the date and reference stay at the designer's positions, with or without a name; no name leaves the area blank", () => {
  const designer = { date: 243.51, ref: 292.5 }; // the artwork's own baselines, rounded
  for (const over of [{}, { consented: false }, { name: "Maximiliana Wilhelmina Anastasia Fitzgerald-Montgomery of Avalon" }]) {
    const svg = fill("strip", over);
    assert.strictEqual(field(svg, "date").y, designer.date, JSON.stringify(over));
    assert.strictEqual(field(svg, "ref").y, designer.ref, JSON.stringify(over));
  }
  assert.ok(!field(fill("strip", { consented: false }), "name"), "the name area is simply blank");
});

test("the longest month and the longest bounded reference fit the square and the strip, measured", () => {
  const longestMonth = siteDate("2026-09-30");
  assert.strictEqual(longestMonth, "30 September 2026", "the site's own format");
  const longestRef = `UPD-2026-T${"9".repeat(15)}`; // REFERENCE_PATTERN's longest bounded form
  for (const format of ["square", "strip"]) {
    const svg = fill(format, { date: longestMonth, reference: longestRef });
    assert.deepStrictEqual(field(svg, "date").texts, ["ADOPTION DATE: 30 SEPTEMBER 2026"]);
    assert.deepStrictEqual(field(svg, "ref").texts, [`VERIFICATION REF: ${longestRef}`]);
    fitsBox(format, svg);
  }
  // The square keeps the designer's sizes for both; the strip's narrower box shrinks them a little.
  const sq = fill("square", { date: longestMonth, reference: longestRef });
  assert.strictEqual(field(sq, "date").size, 23);
  assert.strictEqual(field(sq, "ref").size, 21);
});

test("a reference far longer than any issued is shrunk to fit, never cut", () => {
  const huge = `UPD-2026-${"1".repeat(40)}`;
  for (const format of ["square", "strip"]) {
    const svg = fill(format, { reference: huge });
    const ref = field(svg, "ref");
    assert.deepStrictEqual(ref.texts, [`VERIFICATION REF: ${huge}`], "the whole reference");
    assert.ok(ref.size < 21, `${format}: shrunk (${ref.size}px)`);
    assert.strictEqual(ref.ls, spacingAt(format === "square" ? 1 : 2, 21, ref.size), "letter spacing scales with the type");
    fitsBox(format, svg);
  }
});

test("a long name wraps to two lines on both formats; every word is kept", () => {
  const long = "Maximiliana Wilhelmina Anastasia Fitzgerald-Montgomery of Avalon";
  for (const format of ["square", "strip"]) {
    assert.strictEqual(FORMATS[format].nameLines, 2, format);
    const svg = fill(format, { name: long });
    const name = field(svg, "name");
    assert.strictEqual(name.texts.length, 2, format);
    assert.strictEqual(name.texts.join(" "), long.toUpperCase(), "nothing truncated");
    fitsBox(format, svg);
  }
  // On the square a second name line moves the date and reference down one line.
  const sq = fill("square", { name: long });
  assert.ok(field(sq, "date").y > field(fill("square"), "date").y);
});

test("strip: both name lines stay inside the designer's guide box", () => {
  const box = textBox(ART.strip, "strip");
  assert.deepStrictEqual([box.top, box.bottom].map((v) => Math.round(v * 100) / 100), [115.56, 199.22]);
  for (const name of ["Jane Doe", "Maximiliana Wilhelmina Anastasia Fitzgerald-Montgomery of Avalon",
    "Bartholomew Montgomery-Featherstonehaugh Cholmondeley Worthington Abernathy Fitzwilliam the Third of Somewhere Long"]) {
    const svg = fill("strip", { name });
    const n = field(svg, "name");
    const lh = Math.round(n.size * 1.2 * 100) / 100;
    const last = n.y + (n.texts.length - 1) * lh;
    assert.ok(n.y - n.size * 0.75 >= box.top, `${name}: first line's capitals start inside the box`);
    assert.ok(last + n.size * 0.25 <= box.bottom + 0.01, `${name}: last line ends inside the box (${last.toFixed(1)})`);
    assert.strictEqual(n.texts.join(" "), name.toUpperCase());
    fitsBox("strip", svg);
  }
});

test("the canvas never grows: the output viewBox always equals the artwork's", () => {
  const extreme = Array.from({ length: 40 }, (_, i) => `Name${i}`).join(" ");
  const cases = [{}, { consented: false }, { name: extreme }, { reference: `UPD-2026-${"1".repeat(40)}` },
    { name: extreme, reference: `UPD-2026-T${"9".repeat(15)}`, date: siteDate("2026-09-30") }];
  for (const format of ["square", "strip"]) {
    for (const over of cases) {
      const svg = fill(format, over);
      const boxes = [...svg.matchAll(/viewBox="([^"]+)"/g)].map((m) => m[1]);
      assert.deepStrictEqual(boxes, [FORMATS[format].viewBox], `${format} ${JSON.stringify(over).slice(0, 40)}`);
      assert.strictEqual(field(svg, "name") ? field(svg, "name").texts.join(" ") : "", over.consented === false ? "" : String(over.name ?? "Jane Doe").toUpperCase());
    }
  }
  // Square: with the longest name, everything still ends inside 1024.
  const sq = fill("square", { name: extreme });
  const ref = field(sq, "ref");
  assert.ok(ref.y + ref.size * 0.25 <= 1024, `reference ends at ${(ref.y + ref.size * 0.25).toFixed(1)}`);
});

test("a non-Latin name is measured (unknown glyphs count as the widest) and still fits", () => {
  for (const name of ["Ηλιάνα Παπαδοπούλου", "李小龍", "Łukasz Żółć-Wąsowicz"]) {
    for (const format of ["square", "strip"]) {
      const svg = fill(format, { name });
      assert.strictEqual(field(svg, "name").texts.join(" "), name.toUpperCase(), `${format} ${name}`);
      fitsBox(format, svg);
    }
  }
});

test("values are escaped, and the artwork's id is scoped per instance", () => {
  const svg = fill("square", { name: `A <b>&"x"`, reference: "UPD-2026-0001<script>" });
  assert.ok(!svg.includes("<b>") && !svg.includes("<script>"));
  assert.ok(svg.includes("A &lt;B&gt;&amp;&quot;X&quot;"));
  const a = fill("square", { uid: "one" });
  const b = fill("square", { uid: "two" });
  assert.ok(a.includes('id="Layer_1_one"') && b.includes('id="Layer_1_two"'));
  assert.ok(!/id="Layer_1"/.test(a));
});

test("the lines use the self-hosted families at weight 700", () => {
  const svg = fill("square");
  assert.ok(svg.includes('font-family="Gelasio, Georgia, serif" font-weight="700"'));
  assert.ok(svg.includes(`font-family="'IBM Plex Mono', monospace" font-weight="700"`));
  assert.ok(!/Gelasio-Bold|IBMPlexMono-Bold/.test(svg), "no PostScript names left for the browser to miss");
});
