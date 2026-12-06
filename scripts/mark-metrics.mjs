// scripts/mark-metrics.mjs — the advance widths the Conscience Mark injector
// measures with (src/lib/conscienceMark.js).
//
// Reads the self-hosted woff2 files (public/fonts, mirrored by
// scripts/fetch-fonts.mjs) with no dependency: Node's built-in Brotli, then the
// head, hhea, maxp, cmap and hmtx tables. For Gelasio Bold and IBM Plex Mono
// Bold it records, for every character in the latin and latin-ext files, its
// advance width in font units, plus the font's units per em and its widest
// advance (used for any character not in the table). Kerning is not read: the
// injector adds a margin instead, so a measured line errs wide, never narrow.
//
// If a font's hmtx table is stored in WOFF2's "transformed" form, this stops
// with an error rather than guessing (it is reconstructed from glyf, which this
// reader does not do).
//
// Usage:  node scripts/mark-metrics.mjs            # prints the module for src/lib/markMetrics.js
//         node scripts/mark-metrics.mjs --check    # exits 1 if src/lib/markMetrics.js is stale
// (It never writes into the repo itself; the printed module is saved by hand.)

import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const OUT = path.join(ROOT, "src", "lib", "markMetrics.js");

export const SOURCES = {
  "Gelasio-Bold": ["gelasio/gelasio-normal-latin.woff2", "gelasio/gelasio-normal-latin-ext.woff2"],
  "IBMPlexMono-Bold": ["ibm-plex-mono/ibm-plex-mono-normal-latin.woff2", "ibm-plex-mono/ibm-plex-mono-normal-latin-ext.woff2"],
};

const KNOWN_TAGS = [
  "cmap", "head", "hhea", "hmtx", "maxp", "name", "OS/2", "post", "cvt ", "fpgm", "glyf", "loca", "prep", "CFF ",
  "VORG", "EBDT", "EBLC", "gasp", "hdmx", "kern", "LTSH", "PCLT", "VDMX", "vhea", "vmtx", "BASE", "GDEF", "GPOS",
  "GSUB", "EBSC", "JSTF", "MATH", "CBDT", "CBLC", "COLR", "CPAL", "SVG ", "sbix", "acnt", "avar", "bdat", "bloc",
  "bsln", "cvar", "fdsc", "feat", "fmtx", "fvar", "gvar", "hsty", "just", "lcar", "mort", "morx", "opbd", "prop",
  "trak", "Zapf", "Silf", "Glat", "Gloc", "Feat", "Sill",
];

function readBase128(buf, pos) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    const b = buf[pos.p++];
    if (i === 0 && b === 0x80) throw new Error("woff2: UIntBase128 with a leading zero");
    value = value * 128 + (b & 0x7f);
    if (!(b & 0x80)) return value;
  }
  throw new Error("woff2: UIntBase128 longer than 5 bytes");
}

// The tables of one woff2 file, decompressed: { tag: Buffer }.
export function woff2Tables(buf) {
  if (buf.toString("latin1", 0, 4) !== "wOF2") throw new Error("not a woff2 file");
  const numTables = buf.readUInt16BE(12);
  const compressedSize = buf.readUInt32BE(20);
  const pos = { p: 48 };
  const dir = [];
  for (let i = 0; i < numTables; i++) {
    const flags = buf[pos.p++];
    const tagIndex = flags & 0x3f;
    const tag = tagIndex === 63 ? buf.toString("latin1", pos.p, (pos.p += 4)) : KNOWN_TAGS[tagIndex];
    const version = flags >> 6;
    const origLength = readBase128(buf, pos);
    const isGlyfLoca = tag === "glyf" || tag === "loca";
    const transformed = isGlyfLoca ? version !== 3 : version !== 0;
    const length = transformed ? readBase128(buf, pos) : origLength;
    dir.push({ tag, transformed, length });
  }
  const data = zlib.brotliDecompressSync(buf.subarray(pos.p, pos.p + compressedSize));
  const tables = {};
  let off = 0;
  for (const t of dir) {
    if (t.tag === "hmtx" && t.transformed) {
      throw new Error("woff2: hmtx is stored transformed — read the widths from the OFL .ttf instead (ask first)");
    }
    tables[t.tag] = data.subarray(off, off + t.length);
    off += t.length;
  }
  return tables;
}

// codepoint → glyph id, from the best Unicode cmap subtable (format 12 or 4).
function cmapMap(cmap) {
  const n = cmap.readUInt16BE(2);
  const subs = [];
  for (let i = 0; i < n; i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    const offset = cmap.readUInt32BE(8 + i * 8);
    subs.push({ platform, encoding, offset, format: cmap.readUInt16BE(offset) });
  }
  const pick = subs.find((s) => s.format === 12) || subs.find((s) => s.format === 4 && (s.platform === 3 || s.platform === 0));
  if (!pick) throw new Error("cmap: no Unicode format 4 or 12 subtable");
  const map = new Map();
  const o = pick.offset;
  if (pick.format === 12) {
    const groups = cmap.readUInt32BE(o + 12);
    for (let g = 0; g < groups; g++) {
      const start = cmap.readUInt32BE(o + 16 + g * 12);
      const end = cmap.readUInt32BE(o + 20 + g * 12);
      const glyph = cmap.readUInt32BE(o + 24 + g * 12);
      for (let c = start; c <= end; c++) map.set(c, glyph + (c - start));
    }
    return map;
  }
  const segX2 = cmap.readUInt16BE(o + 6);
  const ends = o + 14;
  const starts = ends + segX2 + 2;
  const deltas = starts + segX2;
  const ranges = deltas + segX2;
  for (let s = 0; s < segX2 / 2; s++) {
    const end = cmap.readUInt16BE(ends + s * 2);
    const start = cmap.readUInt16BE(starts + s * 2);
    const delta = cmap.readInt16BE(deltas + s * 2);
    const rangeOff = cmap.readUInt16BE(ranges + s * 2);
    for (let c = start; c <= end && c !== 0xffff; c++) {
      let glyph;
      if (rangeOff === 0) glyph = (c + delta) & 0xffff;
      else {
        const at = ranges + s * 2 + rangeOff + (c - start) * 2;
        glyph = cmap.readUInt16BE(at);
        if (glyph !== 0) glyph = (glyph + delta) & 0xffff;
      }
      if (glyph !== 0) map.set(c, glyph);
    }
  }
  return map;
}

// { unitsPerEm, advances: { codepoint: width } } for one woff2 file.
export function fontAdvances(buf) {
  const t = woff2Tables(buf);
  const unitsPerEm = t.head.readUInt16BE(18);
  const numberOfHMetrics = t.hhea.readUInt16BE(34);
  const hmtx = t.hmtx;
  const advanceOf = (glyph) => hmtx.readUInt16BE(Math.min(glyph, numberOfHMetrics - 1) * 4);
  const advances = {};
  for (const [cp, glyph] of cmapMap(t.cmap)) advances[cp] = advanceOf(glyph);
  return { unitsPerEm, advances };
}

export function buildMetrics(fontsDir = path.join(ROOT, "public", "fonts")) {
  const out = {};
  for (const [name, files] of Object.entries(SOURCES)) {
    let unitsPerEm = null;
    const advances = {};
    for (const f of files) {
      const m = fontAdvances(fs.readFileSync(path.join(fontsDir, f)));
      if (unitsPerEm != null && unitsPerEm !== m.unitsPerEm) throw new Error(`${name}: units per em differ between files`);
      unitsPerEm = m.unitsPerEm;
      Object.assign(advances, m.advances);
    }
    const sorted = Object.fromEntries(Object.keys(advances).map(Number).sort((a, b) => a - b).map((k) => [k, advances[k]]));
    out[name] = { unitsPerEm, maxAdvance: Math.max(...Object.values(sorted)), advances: sorted };
  }
  return out;
}

// Short lines (twelve characters each), so the module reads and diffs cleanly.
export function renderModule(metrics) {
  const lines = [
    "// src/lib/markMetrics.js — GENERATED by scripts/mark-metrics.mjs; do not edit.",
    "// Advance widths (font units) of every character in the self-hosted latin and",
    "// latin-ext files of the Conscience Mark's two typefaces, keyed by codepoint,",
    "// for the injector's width measurement. test/conscience-mark-inject.test.js",
    "// regenerates it from public/fonts and checks it is current.",
    "export const MARK_METRICS = {",
  ];
  for (const [name, m] of Object.entries(metrics)) {
    lines.push(`  "${name}": {`, `    unitsPerEm: ${m.unitsPerEm},`, `    maxAdvance: ${m.maxAdvance},`, "    advances: {");
    const entries = Object.entries(m.advances).map(([cp, w]) => `${cp}: ${w},`);
    for (let i = 0; i < entries.length; i += 12) lines.push(`      ${entries.slice(i, i + 12).join(" ")}`);
    lines.push("    },", "  },");
  }
  lines.push("};", "");
  return lines.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const text = renderModule(buildMetrics());
  if (process.argv.includes("--check")) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, "utf8") : "";
    if (current !== text) { console.error("src/lib/markMetrics.js is stale; run node scripts/mark-metrics.mjs"); process.exit(1); }
    console.log("markMetrics.js is current");
  } else {
    process.stdout.write(text);
  }
}
