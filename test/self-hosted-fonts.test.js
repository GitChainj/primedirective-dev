// The self-hosted web fonts (Gate 3 item 15): public/fonts is complete, intact
// and licensed. fonts.css and the files on disk agree in both directions, every
// file matches the sha256 MANIFEST.json recorded when it was mirrored, every
// family carries its SIL Open Font License, and every family/style/weight the
// site uses has a rule.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");
const FONTS = path.join(REPO, "public", "fonts");
const CSS = fs.readFileSync(path.join(FONTS, "fonts.css"), "utf8");
const MANIFEST = JSON.parse(fs.readFileSync(path.join(FONTS, "MANIFEST.json"), "utf8"));

const rules = [...CSS.matchAll(/@font-face\s*\{([^}]*)\}/g)].map((m) => {
  const prop = (n) => (new RegExp(`${n}\\s*:\\s*([^;]+);`).exec(m[1]) || [])[1];
  return {
    family: prop("font-family").replace(/^'|'$/g, ""),
    style: prop("font-style"),
    weight: prop("font-weight"),
    display: prop("font-display"),
    url: /url\(([^)]+)\)/.exec(prop("src"))[1],
    range: prop("unicode-range"),
  };
});
const woff2OnDisk = () => fs.readdirSync(FONTS, { recursive: true })
  .filter((p) => p.endsWith(".woff2")).map((p) => p.split(path.sep).join("/")).sort();

test("fonts.css points only at files under /fonts/ that exist, and every file is used", () => {
  assert.ok(rules.length > 0);
  const used = new Set();
  for (const r of rules) {
    assert.match(r.url, /^\/fonts\/[a-z0-9-]+\/[a-z0-9-]+\.woff2$/, `same-origin path: ${r.url}`);
    const rel = r.url.slice("/fonts/".length);
    assert.ok(fs.existsSync(path.join(FONTS, rel)), `${r.url} exists`);
    used.add(rel);
    assert.ok(r.range, `${r.url} keeps its unicode-range`);
    assert.strictEqual(r.display, "swap");
  }
  assert.deepStrictEqual([...used].sort(), woff2OnDisk(), "no font file is unreferenced");
});

test("every file matches the sha256 and size recorded in MANIFEST.json, and nothing is missing from it", () => {
  assert.deepStrictEqual(MANIFEST.files.map((f) => f.path).sort(), woff2OnDisk());
  for (const f of MANIFEST.files) {
    const buf = fs.readFileSync(path.join(FONTS, f.path));
    assert.strictEqual(buf.length, f.bytes, f.path);
    assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), f.sha256, f.path);
    assert.match(f.source_url, /^https:\/\/fonts\.gstatic\.com\//, "provenance recorded");
    // A real woff2, not an error page.
    assert.strictEqual(buf.subarray(0, 4).toString("latin1"), "wOF2", f.path);
  }
});

test("each family folder carries its SIL Open Font License", () => {
  for (const dir of ["cormorant-garamond", "dm-sans", "gelasio", "ibm-plex-mono", "jetbrains-mono"]) {
    const ofl = fs.readFileSync(path.join(FONTS, dir, "OFL.txt"), "utf8");
    assert.match(ofl, /SIL Open Font License, Version 1\.1/, dir);
  }
});

test("every family, style and weight the site requests has a rule", () => {
  const want = {
    "Cormorant Garamond": { normal: [300, 400, 500, 600, 700], italic: [300, 400] },
    "DM Sans": { normal: [300, 400, 500, 600, 700] },
    // The Conscience Mark's typefaces, bold only.
    "Gelasio": { normal: [700] },
    "IBM Plex Mono": { normal: [700] },
    "JetBrains Mono": { normal: [300, 400, 500] },
  };
  for (const [family, styles] of Object.entries(want)) {
    for (const [style, weights] of Object.entries(styles)) {
      for (const w of weights) {
        assert.ok(
          rules.some((r) => r.family === family && r.style === style && Number(r.weight) === w && /U\+0000-00FF/.test(r.range)),
          `${family} ${style} ${w} (latin)`,
        );
      }
    }
  }
});

test("the Conscience Mark fonts carry latin and latin-ext, the two subsets the PNG export inlines", () => {
  for (const family of ["Gelasio", "IBM Plex Mono"]) {
    const latin = rules.find((r) => r.family === family && /U\+0000-00FF/.test(r.range));
    const latinExt = rules.find((r) => r.family === family && /U\+0100-02BA/.test(r.range));
    assert.ok(latin && fs.existsSync(path.join(REPO, "public", latin.url)), `${family} latin`);
    assert.ok(latinExt && fs.existsSync(path.join(REPO, "public", latinExt.url)), `${family} latin-ext`);
    assert.strictEqual(latin.weight, "700");
  }
});
