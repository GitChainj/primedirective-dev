// No runtime request to a third-party font host (Gate 3 item 15). The site
// loads its web fonts from /fonts (public/fonts, test/self-hosted-fonts.test.js
// checks those files), the CSP allows fonts from our own origin only, and the
// three frozen legal snapshots — which are never edited — are named here as the
// only files that still link Google Fonts (under font-src 'self' they render in
// system fonts; their text is untouched).

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const THIRD_PARTY_FONTS = /fonts\.googleapis\.com|fonts\.gstatic\.com/;

// The frozen snapshots, byte for byte as they stand. Never edited.
const FROZEN = {
  "public/legal/privacy-2026-09-27.html": "eddd37c0ccdcb0a26bb525f8fa95f5b5e6ccac50408ab22c75d22513c3125e1b",
  "public/legal/terms-2026-10-06.html": "b05c07de4b2129e24393688ef3f5490c4b9f73c7427918e6be72225cf6436ba1",
  "public/legal/terms-2026-10-13.html": "b8fe53ef98e58f33602a20b1024a2f0b66489bc54ec4dce220e2067b3a2da6f5",
};
// Files that name the Google hosts on purpose, never to load from them at runtime:
// the one-off mirror script and the provenance record it writes.
const EXEMPT = new Set([
  ...Object.keys(FROZEN),
  "scripts/fetch-fonts.mjs",
  "public/fonts/MANIFEST.json",
]);

function walk(rel, out = []) {
  const abs = path.join(REPO, rel);
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    for (const f of fs.readdirSync(abs)) walk(path.posix.join(rel, f), out);
  } else if (/\.(jsx?|mjs|cjs|css|html|json|txt|md|svg)$/.test(rel)) {
    out.push(rel);
  }
  return out;
}

test("nothing the site serves or runs names a third-party font host (except the named exemptions)", () => {
  const files = [...walk("src"), ...walk("api"), ...walk("scripts"), ...walk("public"), "index.html", "vercel.json"];
  const offenders = files.filter((f) => !EXEMPT.has(f) && THIRD_PARTY_FONTS.test(read(f)));
  assert.deepStrictEqual(offenders, []);
});

test("the three frozen legal snapshots are byte-unchanged, and still the only pages that link Google Fonts", () => {
  for (const [file, sha] of Object.entries(FROZEN)) {
    const buf = fs.readFileSync(path.join(REPO, file));
    assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), sha, `${file} is frozen`);
    assert.ok(THIRD_PARTY_FONTS.test(buf.toString("utf8")), `${file} keeps its original font link`);
  }
});

test("the CSP allows fonts and stylesheets from our own origin only", () => {
  const vercel = JSON.parse(read("vercel.json"));
  const csp = vercel.headers.flatMap((h) => h.headers).find((h) => h.key === "Content-Security-Policy").value;
  const directive = (name) => (csp.split(";").map((d) => d.trim()).find((d) => d.startsWith(`${name} `)) || "");
  assert.strictEqual(directive("font-src"), "font-src 'self'");
  assert.strictEqual(directive("style-src"), "style-src 'self' 'unsafe-inline'");
  assert.ok(!THIRD_PARTY_FONTS.test(csp));
});

test("index.html loads /fonts/fonts.css and preloads files that exist", () => {
  const html = read("index.html");
  assert.match(html, /<link rel="stylesheet" href="\/fonts\/fonts\.css" \/>/);
  const preloads = [...html.matchAll(/<link rel="preload" href="(\/fonts\/[^"]+\.woff2)" as="font" type="font\/woff2" crossorigin \/>/g)].map((m) => m[1]);
  assert.ok(preloads.length >= 1);
  for (const p of preloads) assert.ok(fs.existsSync(path.join(REPO, "public", p)), `${p} exists`);
});

test("the Mark's PNG export inlines Gelasio and IBM Plex Mono (latin, latin-ext) from our own /fonts, never a remote host", () => {
  const src = read("src", "ConscienceMark.jsx");
  const urls = [...src.matchAll(/url: "(\/fonts\/[^"]+\.woff2)"/g)].map((m) => m[1]);
  assert.deepStrictEqual(urls, [
    "/fonts/gelasio/gelasio-normal-latin.woff2",
    "/fonts/gelasio/gelasio-normal-latin-ext.woff2",
    "/fonts/ibm-plex-mono/ibm-plex-mono-normal-latin.woff2",
    "/fonts/ibm-plex-mono/ibm-plex-mono-normal-latin-ext.woff2",
  ]);
  for (const u of urls) assert.ok(fs.existsSync(path.join(REPO, "public", u)), `${u} exists`);
  assert.ok(!/fetch\(\s*["'`]https?:/.test(src), "no remote fetch for fonts");
});

test("no component imports a font stylesheet; the families they name are all in fonts.css", () => {
  const families = new Set([...read("public", "fonts", "fonts.css").matchAll(/font-family: '([^']+)'/g)].map((m) => m[1]));
  for (const f of walk("src")) {
    const s = read(f);
    assert.ok(!/@import\s+url\(/.test(s), `${f} imports no stylesheet`);
    for (const name of ["Cormorant Garamond", "DM Sans", "Gelasio", "IBM Plex Mono", "JetBrains Mono"]) {
      if (s.includes(`'${name}'`)) assert.ok(families.has(name), `${name} (used in ${f}) is self-hosted`);
    }
  }
});
