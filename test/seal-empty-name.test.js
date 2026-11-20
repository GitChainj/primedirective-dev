// Empty-name render (pre-B3 fix): when no name is displayed, injectSeal OMITS the
// name <text> entirely rather than leaving a blank slot, and the date moves up to
// the name's baseline (firstBaseline). A name-present render stays BYTE-IDENTICAL to
// the pre-change output — the fixtures under test/fixtures/ were captured from the
// previous commit's injectSeal (via git show), so this pins that the fix changed
// only the no-name path. The baseline-nudge assertion is HORIZONTAL on purpose:
// vertical uses firstBaseline = N.ty, so only the horizontal path exercises the
// "0.30 * (hasName ? N.fs : D.fs)" change (item 1).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { injectSeal } from "../src/lib/personalisedSeal.js";

const REPO = path.resolve(import.meta.dirname, "..");
const svgV = fs.readFileSync(path.join(REPO, "src/assets/seals/seal-vertical/display.svg"), "utf8");
const svgH = fs.readFileSync(path.join(REPO, "src/assets/seals/seal-horizontal/display.svg"), "utf8");
const BASE = { date: "3 May 2026", reference: "UPD-2026-0007", uid: "test" };

const withNameV = injectSeal(svgV, { ...BASE, name: "Jane Doe", orientation: "vertical" });
const noNameV = injectSeal(svgV, { ...BASE, name: "", orientation: "vertical" });
const withNameH = injectSeal(svgH, { ...BASE, name: "Jane Doe", orientation: "horizontal" });
const noNameH = injectSeal(svgH, { ...BASE, name: "", orientation: "horizontal" });

// Mirror injectSeal's own readField/fontSizeMap so the test and the code read the
// same font-size and baseline for a field (they are module-private, not importable).
function fontSizeMap(svg) {
  const style = (svg.match(/<style[^>]*>([\s\S]*?)<\/style>/) || [, ""])[1];
  const map = {};
  for (const m of style.matchAll(/\.(st\d+)\s*{[^}]*font-size:\s*([\d.]+)px/g)) map[m[1]] = parseFloat(m[2]);
  return map;
}
function fieldAttrs(svg, placeholder) {
  return svg.match(new RegExp(`<text\\b([^>]*)>${placeholder}</text>`))[1];
}
function fsOf(svg, placeholder, fsMap) {
  const cls = (fieldAttrs(svg, placeholder).match(/class="([^"]+)"/) || [, ""])[1];
  return cls.split(/\s+/).map((c) => fsMap[c]).find((v) => v != null) || 16;
}
function tyOf(svg, placeholder) {
  return parseFloat(fieldAttrs(svg, placeholder).match(/matrix\(1 0 0 1 [\d.]+ ([\d.]+)\)/)[1]);
}
const dateBaselineOf = (out) =>
  parseFloat(out.match(/<text transform="matrix\(1 0 0 1 [\d.]+ ([\d.]+)\)"[^>]*>3 MAY 2026<\/text>/)[1]);

test("with a name: the output contains the name's <text> element", () => {
  assert.match(withNameV, /<tspan[^>]*>JANE DOE<\/tspan>/, "the uppercased name is rendered in a name tspan");
});

test("without a name: the output contains NO name <text> element at all (not a blank slot)", () => {
  assert.ok(!/<tspan/.test(noNameV), "no <tspan> — the multi-line name element is absent (date/ref are plain <text>)");
  assert.ok(!noNameV.includes("ADOPTER NAME"), "the ADOPTER NAME placeholder is removed, not left as an empty slot");
});

test("without a name (horizontal): the date baseline equals firstBaseline, keyed to D.fs — NOT N.fs (item 1)", () => {
  const fsMap = fontSizeMap(svgH);
  const H = parseFloat(svgH.match(/viewBox="0 0 [\d.]+ ([\d.]+)"/)[1]);
  const Dfs = fsOf(svgH, "ADOPTION DATE", fsMap);
  const Nfs = fsOf(svgH, "ADOPTER NAME", fsMap);
  const gapDR = tyOf(svgH, "VERIFICATION REF") - tyOf(svgH, "ADOPTION DATE");
  const expectedWithD = H / 2 - gapDR / 2 + 0.30 * Dfs;
  const expectedWithN = H / 2 - gapDR / 2 + 0.30 * Nfs;

  assert.notStrictEqual(Dfs, Nfs, "sanity: the date and name font sizes differ, so the nudge key is observable");
  assert.strictEqual(dateBaselineOf(noNameH), expectedWithD, "firstBaseline nudged by the FIRST rendered line's size (the date)");
  assert.notStrictEqual(dateBaselineOf(noNameH), expectedWithN, "and NOT the absent name's size");
});

test("with a name: the output is BYTE-IDENTICAL to the pre-change output, both orientations", () => {
  assert.strictEqual(withNameV, fs.readFileSync(path.join(REPO, "test/fixtures/seal-vertical-with-name.svg"), "utf8"), "vertical unchanged");
  assert.strictEqual(withNameH, fs.readFileSync(path.join(REPO, "test/fixtures/seal-horizontal-with-name.svg"), "utf8"), "horizontal unchanged");
});
