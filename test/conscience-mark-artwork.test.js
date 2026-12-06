// The Conscience Mark artwork (the designer's final files, 2026-12-05), vendored
// byte for byte from ~/Stewards-Desk/brand/: the square ("Rectangle Seal.svg")
// and the centre-aligned strip ("Rectangle center Align text.svg"). The corner
// strip stays in the brand folder. Repo names never use "Seal", which is
// reserved for the Ceremonial Seal.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DIR = path.resolve(import.meta.dirname, "..", "src", "assets", "conscience-mark");

const ARTWORK = {
  "conscience-mark-square.svg": { sha256: "55e4f01aa600af03d10663fc35d659e67daed60fe0a17908bddd22d61ff8091e", bytes: 11300, viewBox: "0 0 1024 1024" },
  "conscience-mark-strip.svg": { sha256: "7c74833769385f1da14521f1c772c4f5cb88a7b3f4400b70b40a6a455be30034", bytes: 11474, viewBox: "0 0 1200 360" },
};

test("the two artworks are the designer's files, byte for byte, and nothing else is in the folder", () => {
  assert.deepStrictEqual(fs.readdirSync(DIR).sort(), Object.keys(ARTWORK).sort());
  for (const [file, want] of Object.entries(ARTWORK)) {
    const buf = fs.readFileSync(path.join(DIR, file));
    assert.strictEqual(buf.length, want.bytes, file);
    assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), want.sha256, file);
  }
});

test("each has its size, the four live-field placeholders, and the two self-hosted typefaces", () => {
  for (const [file, want] of Object.entries(ARTWORK)) {
    const svg = fs.readFileSync(path.join(DIR, file), "utf8");
    assert.ok(svg.includes(`viewBox="${want.viewBox}"`), `${file} viewBox`);
    const texts = [...svg.matchAll(/<text\b([^>]*)>([^<]*)<\/text>/g)].map((m) => ({ attrs: m[1], text: m[2] }));
    assert.deepStrictEqual(texts.map((t) => t.text).sort(),
      ["ADOPTER", "ADOPTER NAME", "ADOPTION DATE:", "VERIFICATION REF:"], `${file} fields`);
    for (const t of texts) {
      const family = /font-family="'([^']+)'"/.exec(t.attrs)[1];
      assert.strictEqual(family, t.text === "VERIFICATION REF:" ? "IBMPlexMono-Bold" : "Gelasio-Bold", `${file}: ${t.text}`);
    }
    assert.ok(!/<image\b/.test(svg), `${file}: no embedded raster`);
  }
});

test("no repo name for the Mark uses \"Seal\"", () => {
  for (const file of Object.keys(ARTWORK)) assert.ok(!/seal/i.test(file), file);
});
