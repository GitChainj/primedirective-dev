// scripts/fetch-fonts.mjs — mirror the site's web fonts onto our own host.
//
// One-off and re-runnable; NOT part of the build. It requests the one Google
// Fonts CSS2 URL that covers every family and weight the site uses, downloads
// every .woff2 that stylesheet lists (all subsets Google serves, each with its
// unicode-range, so a browser still fetches only the ranges a page needs), and
// writes:
//
//   <out>/fonts.css            the same @font-face rules, url()s pointing at /fonts/…
//   <out>/MANIFEST.json        every file: source URL, sha256, bytes, family, style, subset, weights
//   <out>/<family>/*.woff2     the font files, byte for byte as Google served them
//   <out>/<family>/OFL.txt     the family's SIL Open Font License, from github.com/google/fonts
//
// The files are byte-identical to what the site loaded from Google, so the
// typefaces do not change. Usage:  node scripts/fetch-fonts.mjs <out-dir>
// (public/fonts is the destination in the repo). Sends nothing but the requests.

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

// Gelasio Bold and IBM Plex Mono Bold are the Conscience Mark's typefaces
// (the designer's artwork, 2026-12-05): bold only, since the Mark uses no other.
export const CSS_URL =
  "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,300;0,400;0,500;0,600;0,700;1,300;1,400&family=DM+Sans:wght@300;400;500;600;700&family=Gelasio:wght@700&family=IBM+Plex+Mono:wght@700&family=JetBrains+Mono:wght@300;400;500&display=swap";

// Google returns woff2 with unicode-range only to a current browser.
const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

export const FAMILIES = {
  "Cormorant Garamond": { slug: "cormorant-garamond", ofl: "cormorantgaramond" },
  "DM Sans": { slug: "dm-sans", ofl: "dmsans" },
  "Gelasio": { slug: "gelasio", ofl: "gelasio" },
  "IBM Plex Mono": { slug: "ibm-plex-mono", ofl: "ibmplexmono" },
  "JetBrains Mono": { slug: "jetbrains-mono", ofl: "jetbrainsmono" },
};
const OFL_URL = (dir) => `https://raw.githubusercontent.com/google/fonts/main/ofl/${dir}/OFL.txt`;

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

async function get(url, as) {
  const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return as === "text" ? res.text() : Buffer.from(await res.arrayBuffer());
}

// Each block is preceded by a /* subset */ comment.
export function parseCss(css) {
  const blocks = [];
  const re = /\/\*\s*([a-z0-9-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  let m;
  while ((m = re.exec(css))) {
    const body = m[2];
    const prop = (name) => {
      const p = new RegExp(`${name}\\s*:\\s*([^;]+);`).exec(body);
      return p ? p[1].trim() : null;
    };
    const family = prop("font-family").replace(/^['"]|['"]$/g, "");
    const src = /url\(([^)]+)\)/.exec(prop("src"))[1];
    blocks.push({
      subset: m[1], family, style: prop("font-style"), weight: prop("font-weight"),
      display: prop("font-display"), src, unicodeRange: prop("unicode-range"),
    });
  }
  return blocks;
}

async function main(out) {
  const css = await get(CSS_URL, "text");
  const blocks = parseCss(css);
  if (blocks.length === 0) throw new Error("no @font-face blocks parsed");

  // One file per distinct URL. Name by family/style/subset; add the weight only
  // if one family/style/subset is served as more than one file.
  const byUrl = new Map();
  const perKey = new Map();
  for (const b of blocks) {
    const key = `${b.family}|${b.style}|${b.subset}`;
    if (!perKey.has(key)) perKey.set(key, new Set());
    perKey.get(key).add(b.src);
  }
  for (const b of blocks) {
    const fam = FAMILIES[b.family];
    if (!fam) throw new Error(`unexpected family ${b.family}`);
    if (!byUrl.has(b.src)) {
      const multi = perKey.get(`${b.family}|${b.style}|${b.subset}`).size > 1;
      const name = `${fam.slug}-${b.style}-${b.subset}${multi ? `-${b.weight}` : ""}.woff2`;
      byUrl.set(b.src, { path: `${fam.slug}/${name}`, family: b.family, style: b.style, subset: b.subset, weights: [] });
    }
    byUrl.get(b.src).weights.push(b.weight);
  }

  const files = [];
  for (const [url, f] of byUrl) {
    const buf = await get(url);
    const dest = path.join(out, f.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, buf);
    files.push({ ...f, source_url: url, sha256: sha256(buf), bytes: buf.length });
  }

  for (const fam of Object.values(FAMILIES)) {
    const text = await get(OFL_URL(fam.ofl), "text");
    fs.mkdirSync(path.join(out, fam.slug), { recursive: true });
    fs.writeFileSync(path.join(out, fam.slug, "OFL.txt"), text);
  }

  const rules = blocks.map((b) => [
    `/* ${b.family} ${b.style} ${b.weight} — ${b.subset} */`,
    "@font-face {",
    `  font-family: '${b.family}';`,
    `  font-style: ${b.style};`,
    `  font-weight: ${b.weight};`,
    `  font-display: ${b.display || "swap"};`,
    `  src: url(/fonts/${byUrl.get(b.src).path}) format('woff2');`,
    `  unicode-range: ${b.unicodeRange};`,
    "}",
  ].join("\n"));
  const header = [
    "/* Self-hosted web fonts (Gate 3 item 15). Mirrored byte for byte from Google",
    " * Fonts by scripts/fetch-fonts.mjs; MANIFEST.json records each file's source",
    " * and sha256. Cormorant Garamond, DM Sans, Gelasio, IBM Plex Mono and JetBrains",
    " * Mono are licensed under the SIL Open Font License 1.1 — see OFL.txt in each",
    " * family's folder. */",
  ].join("\n");
  fs.writeFileSync(path.join(out, "fonts.css"), `${header}\n\n${rules.join("\n\n")}\n`);

  files.sort((a, b) => a.path.localeCompare(b.path));
  fs.writeFileSync(path.join(out, "MANIFEST.json"), JSON.stringify({
    source_css_url: CSS_URL,
    fetched_at: new Date().toISOString(),
    licence: "SIL Open Font License 1.1 (OFL.txt in each family folder)",
    files,
  }, null, 2) + "\n");

  const total = files.reduce((n, f) => n + f.bytes, 0);
  console.log(`${blocks.length} @font-face rules, ${files.length} files, ${total} bytes → ${out}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2];
  if (!out) { console.error("usage: node scripts/fetch-fonts.mjs <out-dir>"); process.exit(2); }
  main(path.resolve(out)).catch((err) => { console.error(err.message); process.exit(1); });
}
