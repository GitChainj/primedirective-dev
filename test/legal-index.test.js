// /legal: the index of dated legal versions.
// Plan: ~/Stewards-Desk/plans/legal-index-plan.md, §7.
//
// Test 6 (commit 1): the four new snapshots are frozen, byte for byte. Each
// preserves its version's LAST published state on origin/main — the text as it
// stood when it was replaced — rendered in the primedirective.dev chrome
// exactly as the existing snapshots were, with the Google Fonts @import line
// removed (decision 2). The three earlier snapshots stay pinned in
// test/no-third-party-fonts.test.js.
// Tests 1–3 and 5 (commit 2): src/legal/versions.js against the files.
// Test 7 (commit 3): the page, its routes, SEO and prerender. Test 4 follows in
// the launch-date commit.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { LEGAL_DOCUMENTS, LAUNCH_DATE, longDate } from "../src/legal/versions.js";
import { ROUTE_META, renderHeadTags } from "../src/seo.js";

const REPO = path.resolve(import.meta.dirname, "..");
const LEGAL_DIR = path.join(REPO, "public", "legal");
const superseded = LEGAL_DOCUMENTS.flatMap((d) => d.superseded.map((v) => ({ ...v, doc: d })));

// ── 1. Every link resolves, and no snapshot is left out ──

test("1. every /legal/ link names a file that exists, and every snapshot in public/legal/ is listed", () => {
  const listed = superseded.map((v) => v.href);
  for (const href of listed) {
    assert.match(href, /^\/legal\/[a-z-]+-\d{4}-\d{2}-\d{2}\.html$/, href);
    assert.ok(fs.existsSync(path.join(REPO, "public", href)), `${href} exists`);
  }
  assert.strictEqual(new Set(listed).size, listed.length, "no file listed twice");
  // Every .html here is a snapshot: the static index.html was retired when the
  // React page replaced it (test 7 checks it is gone).
  const files = fs.readdirSync(LEGAL_DIR).filter((f) => f.endsWith(".html"));
  assert.deepStrictEqual(files.map((f) => `/legal/${f}`).sort(), [...listed].sort(), "no orphan snapshot, no missing file");
  assert.strictEqual(files.length, 7);
});

// ── 2. Only published commits ──

// The origin/main states the snapshots preserve, verified by rendering each
// one and comparing it with its snapshot (plan §3 and §6). The test cannot run
// git, so this list pins that verification.
const PUBLISHED_COMMITS = new Set(["ad44c57", "10fd6e5", "ed5f5de"]);

test("2. every superseded entry carries a published origin/main commit", () => {
  for (const v of superseded) {
    assert.ok(PUBLISHED_COMMITS.has(v.commit), `${v.href}: ${v.commit}`);
  }
});

// ── 3. The history has no gaps ──

test("3. superseded versions are newest first, each ends when the next newer begins, and the newest ends at launch", () => {
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  for (const d of LEGAL_DOCUMENTS) {
    const s = d.superseded;
    s.forEach((v, i) => {
      assert.match(v.date, iso, `${d.id} ${v.date}`);
      if (i === 0) assert.strictEqual(v.until, LAUNCH_DATE, `${d.id}: the newest superseded version runs until launch`);
      else {
        assert.strictEqual(v.until, s[i - 1].date, `${d.id} ${v.date}: ends when ${s[i - 1].date} begins`);
        assert.ok(v.date < v.until, `${d.id} ${v.date}: begins before it ends`);
      }
    });
  }
  assert.deepStrictEqual(LEGAL_DOCUMENTS.map((d) => d.id), ["terms", "privacy", "certification-licence", "governing-regulations"]);
  assert.deepStrictEqual(LEGAL_DOCUMENTS.find((d) => d.id === "governing-regulations").superseded, [],
    "Regulations Revision 1 was never published");
});

// ── 5. Banners match the list ──

test("5. each snapshot's <title> and banner name the same document and date as its entry", () => {
  for (const v of superseded) {
    const html = fs.readFileSync(path.join(REPO, "public", v.href), "utf8");
    const date = longDate(v.date);
    assert.ok(html.includes(`<title>${v.doc.title} — version of ${date}</title>`), `${v.href}: title`);
    assert.ok(html.includes(`This is the ${v.doc.title} as published on ${date}, preserved unchanged for reference.`), `${v.href}: banner`);
    assert.ok(html.includes(`<a href="${v.doc.current.href}" style="color:#2e6b9e">primedirective.dev${v.doc.current.href}</a>`),
      `${v.href}: links the current version`);
  }
  assert.strictEqual(longDate("2026-06-27"), "27 June 2026");
  assert.strictEqual(longDate(LAUNCH_DATE), LAUNCH_DATE, "the placeholder passes through until launch");
});

// ── 7. The page, its routes, SEO and prerender ──

const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");

test("7. seo.js has a /legal entry with noindex,follow, emitted in the prerendered head", () => {
  const meta = ROUTE_META["/legal"];
  assert.ok(meta);
  assert.strictEqual(meta.robots, "noindex,follow");
  assert.ok(renderHeadTags("/legal").includes('<meta name="robots" content="noindex,follow" />'));
  assert.ok(!renderHeadTags("/terms").includes('name="robots"'), "no other route gains a robots tag");
  assert.ok(!read("public", "sitemap.xml").includes("/legal"), "noindex: not in the sitemap");
});

test("7. /legal is prerendered, rewritten like /terms, routed on both hosts, and the static page is gone", () => {
  const prerender = read("scripts", "prerender.mjs");
  const routes = [.../const ROUTES = \[([\s\S]*?)\];/.exec(prerender)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(routes.includes("/legal"));
  assert.strictEqual(routes.length, 18);
  assert.match(prerender, /Exactly the 18 target routes/);
  const vercel = JSON.parse(read("vercel.json"));
  const rw = (src) => vercel.rewrites.find((r) => r.source === src);
  assert.ok(rw("/terms") && rw("/legal"), "rewritten, as /terms is");
  assert.strictEqual(rw("/legal").destination, rw("/terms").destination);
  const app = read("src", "App.jsx");
  assert.match(app, /if \(path === '\/legal'\)\s+return <LegalIndex wiki=\{true\} \/>;/, "conscience.wiki route");
  assert.match(app, /if \(path === '\/legal'\) \{\s*return <LegalIndex \/>;/, "primedirective.dev route");
  assert.ok(!fs.existsSync(path.join(LEGAL_DIR, "index.html")), "the static page is retired; prerender writes dist/legal/index.html");
});

test("7. the page reads every row from versions.js and carries the decided intro and contact line", async () => {
  const src = read("src", "LegalIndex.jsx");
  assert.match(src, /import \{ LEGAL_DOCUMENTS, LAUNCH_DATE, longDate \} from "\.\/legal\/versions\.js";/);
  assert.match(src, /LEGAL_DOCUMENTS\.map\(/);
  assert.ok(!/\/legal\/[a-z-]+-\d{4}/.test(src), "no snapshot link typed into the page");
  assert.ok(src.includes('"When we change one of these documents, the version it replaced is preserved here, dated, as it stood when it was replaced."'));
  assert.ok(src.includes('"Superseded versions are kept for reference only and are not in force."'));
  assert.ok(src.replace(/\s+/g, " ").includes('Privacy and data-subject requests:{" "} <a href="mailto:privacy@primedirective.dev"'));
  // A superseded row reads "{date} · in force until {until}": the start date is not repeated.
  assert.ok(src.includes('<a href={v.href} className="tou-link">{longDate(v.date)}</a>{" "}'));
  assert.ok(src.includes('<span className="legal-when">· in force until {longDate(v.until)}</span>'));
  assert.ok(!/in force \{longDate\(v\.date\)\}/.test(src), "no repeated start date");
});
const NEW_SNAPSHOTS = {
  "public/legal/terms-2026-06-27.html": ["91b102ac16e3dc0efb8b21bafd8a82bd30fdfd5dd84e818e606769d6eee60b39", "ad44c57"],
  "public/legal/privacy-2026-06-27.html": ["2ec567b949c8683767b9dfd183734d1696655abea2dbd56799eef9ed1aa5982d", "ad44c57"],
  "public/legal/privacy-2026-10-13.html": ["eee1445e36b76799d3b29b1b6db2df1188f07c8c97d011607393dc225aecae9c", "ed5f5de"],
  "public/legal/certification-licence-2026-06-27.html": ["56bdbffba49c872b213aec96fca8d95ed64a9a5874457e469213d98bfc33f601", "ed5f5de"],
};

test("6. the four new snapshots are frozen, byte for byte", () => {
  for (const [file, [sha]] of Object.entries(NEW_SNAPSHOTS)) {
    const buf = fs.readFileSync(path.join(REPO, file));
    assert.strictEqual(crypto.createHash("sha256").update(buf).digest("hex"), sha, `${file} is frozen`);
  }
});

test("6. the new snapshots load no web font, and keep the archive head", () => {
  for (const file of Object.keys(NEW_SNAPSHOTS)) {
    const html = fs.readFileSync(path.join(REPO, file), "utf8");
    assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com|@import/.test(html), `${file}: no Google Fonts line`);
    assert.match(html, /<meta name="robots" content="noindex,follow">/);
    assert.match(html, /<meta name="description" content="Archived, superseded [^"]+\. Preserved for reference; not in force\.">/);
    assert.match(html, /<strong>Superseded version\.<\/strong>/);
  }
});
