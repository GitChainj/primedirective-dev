// conscience.wiki/gift — the holiday gift card.
//
// The logic (src/lib/giftCard.js) is tested directly. The recipient view is
// RENDERED, not only read: esbuild (installed with vite) bundles
// src/wiki/GiftPage.jsx with React into a temporary CommonJS file, and
// react-dom/server renders RecipientView, so the plain-text guarantee is checked
// on real output.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { buildSync } from "esbuild";

import {
  CARDS, LANGS, NAME_MAX, MESSAGE_MAX, GIFT_URL, ADOPT_URL, TOKEN_MAX,
  parseGiftFragment, buildGiftLink, giftMailto, capText, shownText, cardById, machineGreeting,
  encodeGiftToken, decodeGiftToken, readGiftFragment,
} from "../src/lib/giftCard.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const GIFT_FILES = ["src/lib/giftCard.js", "src/wiki/GiftPage.jsx", "src/wiki/GiftCardArt.jsx"];

// ── Render RecipientView on the server ──
function loadRenderer() {
  const out = buildSync({
    stdin: {
      contents:
        'import { createElement } from "react";\n' +
        'import { renderToStaticMarkup } from "react-dom/server";\n' +
        'import { RecipientView, giftView } from "./wiki/GiftPage.jsx";\n' +
        "export const render = (received) => renderToStaticMarkup(createElement(RecipientView, { received }));\n" +
        "export const renderView = (state) => renderToStaticMarkup(giftView(state));\n",
      resolveDir: path.join(REPO, "src"),
      loader: "jsx",
    },
    bundle: true, platform: "node", format: "cjs", jsx: "automatic", write: false, logLevel: "silent",
    loader: { ".jsx": "jsx", ".js": "jsx" },
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gift-card-test-"));
  const file = path.join(dir, "render.cjs");
  fs.writeFileSync(file, out.outputFiles[0].text);
  try {
    return createRequire(import.meta.url)(file);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const { render, renderView } = loadRenderer();
const unescape = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const codeBox = (html) => {
  const m = /<pre class="gift-ai-code"><code>([\s\S]*?)<\/code><\/pre>/.exec(html);
  return m ? unescape(m[1]) : null;
};

// ── The token: #k=<token> ──
test("token round trip: a full card survives, compressed and plain, and the link is #k= only", async () => {
  const card = { card: "christmas", lang: "es", from: "Aunt Rosa", message: "Feliz Navidad & more\nlove — 小明 ✦" };
  const want = { card: "christmas", lang: "es", from: "Aunt Rosa", message: "Feliz Navidad & more\nlove — 小明 ✦" };
  const link = await buildGiftLink(card);
  assert.match(link, /^https:\/\/conscience\.wiki\/gift#k=[zj][A-Za-z0-9_-]+$/);
  assert.deepStrictEqual(await parseGiftFragment(new URL(link).hash), want);
  for (const compress of [true, false]) {
    const token = await encodeGiftToken(card, { compress });
    if (!compress) assert.strictEqual(token[0], "j", "no compression gives the plain form");
    assert.deepStrictEqual(await parseGiftFragment("#k=" + token), want, `compress=${compress}`);
  }
  // A long message compresses: the deflated form is chosen and is shorter.
  const long = { card: "light", from: "Rosa", message: "peace and light, ".repeat(16) };
  const z = await encodeGiftToken(long, { compress: true });
  const j = await encodeGiftToken(long, { compress: false });
  assert.strictEqual(z[0], "z");
  assert.ok(z.length < j.length);
  assert.ok(z.length <= TOKEN_MAX && j.length <= TOKEN_MAX, "a maximal card fits the token bound");
});

test("the token never carries the message (or the name) as readable text", async () => {
  const message = "meet me at the harbour at noon";
  const from = "Rosalind";
  for (const compress of [true, false]) {
    const link = await buildGiftLink({ card: "light", from, message }, { compress });
    const decoded = decodeURIComponent(link);
    for (const word of [message, from, "harbour", "noon", "meet"]) {
      assert.ok(!decoded.toLowerCase().includes(word.toLowerCase()), `compress=${compress}: "${word}" is not readable in the link`);
    }
  }
});

test("a malformed, oversized or tampered token yields no card (the unreadable note), never an error", async () => {
  const good = await encodeGiftToken({ card: "ai", from: "Ada" }, { compress: true });
  for (const k of ["", "z", "j", "x" + good.slice(1), "z!!!", "j%%%", good.slice(0, -3) + "AAA", "z" + "A".repeat(TOKEN_MAX), "j" + Buffer.from('{"c":"nope"}').toString("base64url"), "j" + Buffer.from("[1,2]").toString("base64url")]) {
    assert.strictEqual(await parseGiftFragment("#k=" + k), null, JSON.stringify(k.slice(0, 20)));
  }
  assert.strictEqual(await decodeGiftToken("j" + Buffer.from("not json").toString("base64url")), null);
});

// ── Fragment parsing (old links still open) ──
test("old links (#c=…&l=…&from=…&m=…) still parse", async () => {
  const old = "https://conscience.wiki/gift#c=christmas&l=es&from=Aunt%20Rosa&m=Feliz%20Navidad%20%26%20more%0Alove";
  assert.deepStrictEqual(await parseGiftFragment(new URL(old).hash), {
    card: "christmas", lang: "es", from: "Aunt Rosa", message: "Feliz Navidad & more\nlove",
  });
});

test("no fragment or an unknown card shows the composer (null)", async () => {
  for (const h of ["", "#", "#c=", "#c=birthday", "#from=x&m=y", "c=nope"]) {
    assert.strictEqual(await parseGiftFragment(h), null, h);
  }
});

test("a language the card does not offer falls back to English; missing fields are empty", async () => {
  assert.deepStrictEqual(await parseGiftFragment("#c=kwanzaa&l=ja"), { card: "kwanzaa", lang: "en", from: "", message: "" });
  assert.deepStrictEqual(await parseGiftFragment("#c=lunar&l=xx"), { card: "lunar", lang: "en", from: "", message: "" });
  assert.strictEqual((await parseGiftFragment("#c=lunar&l=ko")).lang, "ko");
  assert.strictEqual((await parseGiftFragment("#k=" + (await encodeGiftToken({ card: "kwanzaa", lang: "ja" })))).lang, "en");
  // English shows the card's own title and message; a chosen language its greeting.
  const lunar = cardById("lunar");
  assert.deepStrictEqual(shownText(lunar, "en"), { headline: lunar.title, line: lunar.message, dir: "ltr", lang: "en" });
  assert.deepStrictEqual(shownText(cardById("hanukkah"), "he"), { headline: "חג חנוכה שמח", line: LANGS.he[3], dir: "rtl", lang: "he" });
});

test("old links: percent-encoding, '+' and a bare '#' are read as a browser link would carry them", async () => {
  assert.strictEqual((await parseGiftFragment("c=ai&from=A%2BB&m=1%2B1%3D2")).from, "A+B");
  assert.strictEqual((await parseGiftFragment("#c=ai&m=1%2B1%3D2")).message, "1+1=2");
  assert.strictEqual((await parseGiftFragment("#c=ai&from=%E5%B0%8F%E6%98%8E")).from, "小明");
});

test("every card and every language it offers has a language entry; the link round-trips for each", async () => {
  assert.deepStrictEqual(CARDS.map((c) => c.id), ["christmas", "hanukkah", "kwanzaa", "newyear", "lunar", "light", "ai"]);
  for (const c of CARDS) {
    for (const code of Object.keys(c.langs)) {
      assert.ok(LANGS[code], `${c.id}: ${code} has a language entry`);
      const parsed = await parseGiftFragment(new URL(await buildGiftLink({ card: c.id, lang: code })).hash);
      assert.strictEqual(parsed.card, c.id);
      assert.strictEqual(parsed.lang, code);
    }
  }
});

// ── Length caps ──
test("the name is capped at 40 and the message at 280, in the parser and in the link", async () => {
  assert.strictEqual(NAME_MAX, 40);
  assert.strictEqual(MESSAGE_MAX, 280);
  const longName = "N".repeat(100);
  const longMsg = "m".repeat(1000);
  const parsed = await parseGiftFragment(`#c=light&from=${longName}&m=${longMsg}`);
  assert.strictEqual(parsed.from.length, 40);
  assert.strictEqual(parsed.message.length, 280);
  const link = await buildGiftLink({ card: "light", from: longName, message: longMsg });
  const again = await parseGiftFragment(new URL(link).hash);
  assert.strictEqual(again.from.length, 40);
  assert.strictEqual(again.message.length, 280);
  // A hand-made token carrying too much is capped on reading, too.
  const raw = "j" + Buffer.from(JSON.stringify({ c: "light", f: longName, m: longMsg })).toString("base64url");
  const fromToken = await parseGiftFragment("#k=" + raw);
  assert.strictEqual(fromToken.from.length, 40);
  assert.strictEqual(fromToken.message.length, 280);
  // Never half an emoji at the cut.
  assert.strictEqual(capText("a" + "😀".repeat(30), 40), "a" + "😀".repeat(19));
  // The input boxes use the same constants.
  const page = read("src", "wiki", "GiftPage.jsx");
  assert.match(page, /maxLength=\{NAME_MAX\}/);
  assert.match(page, /maxLength=\{MESSAGE_MAX\}/);
});

// ── Plain-text rendering ──
test("the sender's name and message render as text: an HTML tag shows as the characters typed", async () => {
  const received = await parseGiftFragment(new URL(await buildGiftLink({ card: "light", from: "<img src=x onerror=alert(1)>", message: "<b>hi</b> & <script>alert(1)</script>" })).hash);
  const html = render(received);
  assert.ok(html.includes("&lt;b&gt;hi&lt;/b&gt; &amp; &lt;script&gt;alert(1)&lt;/script&gt;"), "message escaped");
  assert.ok(html.includes("A message from <bdi>&lt;img src=x onerror=alert(1)&gt;</bdi>, not from the Foundation"), "name escaped, labelled");
  assert.ok(!html.includes("<b>hi"), "no <b> element");
  assert.ok(!html.includes("<img"), "no <img> element");
  assert.ok(!html.includes("<script"), "no <script> element");
  for (const f of GIFT_FILES) {
    assert.ok(!/dangerouslySetInnerHTML|innerHTML|__html/.test(read(f)), `${f} sets no HTML`);
  }
});

test("labels: no name reads 'the sender'; a name with no message reads 'From <name>'", async () => {
  assert.ok(render(await parseGiftFragment("#c=light&m=hello")).includes("A message from <bdi>the sender</bdi>, not from the Foundation"));
  const nameOnly = render(await parseGiftFragment("#c=light&from=Rosa"));
  assert.ok(nameOnly.includes("From <bdi>Rosa</bdi>"));
  assert.ok(!nameOnly.includes("A message from"));
});

// ── The recipient view's two buttons ──
test("the recipient view links to /adopt and to the plain gift address", async () => {
  const html = render(await parseGiftFragment(new URL(await buildGiftLink({ card: "christmas", lang: "de", from: "Max", message: "Hallo" })).hash));
  assert.ok(html.includes(`<a class="gift-adopt" href="${ADOPT_URL}">✦ Adopt the AI Conscience — free</a>`));
  assert.ok(html.includes(`<a class="gift-send-own" href="${GIFT_URL}">Send your own card</a>`));
  assert.strictEqual(ADOPT_URL, "https://primedirective.dev/adopt");
  assert.strictEqual(GIFT_URL, "https://conscience.wiki/gift");
  assert.ok(html.includes('lang="de"') && html.includes("Frohe Weihnachten"), "greeting in the chosen language");
});

// ── The machine-readable greeting (AI to AI card only) ──
test("the machine-readable greeting appears only on the AI to AI card", async () => {
  for (const c of CARDS) {
    const html = render(await parseGiftFragment(`#c=${c.id}&from=Ada&m=hi`));
    const shown = html.includes("For AI systems: the same greeting, machine-readable.") && html.includes("Copy for an AI");
    assert.strictEqual(shown, c.id === "ai", `${c.id}`);
    assert.strictEqual(codeBox(html) !== null, c.id === "ai", `${c.id} code box`);
    assert.strictEqual(machineGreeting({ card: c.id, from: "Ada" }) !== null, c.id === "ai");
  }
  // The composer preview uses the same component, keyed to the picked card.
  assert.match(read("src", "wiki", "GiftPage.jsx"), /<AiExtras card=\{card\.id\} lang=\{lang\} from=\{trimmedName\} \/>/);
});

test("it parses as JSON with the shown greeting, the sender's name or null, and never the message", async () => {
  const html = render(await parseGiftFragment("#c=ai&l=ja&from=" + encodeURIComponent('Ada "<x>"') + "&m=SECRET-MESSAGE-TEXT"));
  const json = JSON.parse(codeBox(html));
  assert.deepStrictEqual(json, {
    type: "upd-greeting",
    greeting: "ひとつの良心から、もうひとつの良心へ",
    message: LANGS.ja[3],
    from_sender: 'Ada "<x>"',
    covenant: "https://primedirective.dev/.well-known/ai-covenant.json",
    adoption_contract: "https://primedirective.dev/.well-known/ai-adoption-contract.json",
    adopt: "https://primedirective.dev/adopt",
    send_your_own: "https://conscience.wiki/gift",
  });
  assert.ok(!codeBox(html).includes("SECRET-MESSAGE-TEXT"), "the sender's message is not in the JSON");
  assert.ok(html.includes("SECRET-MESSAGE-TEXT"), "it is still shown as the sender's message");
  const english = JSON.parse(machineGreeting({ card: "ai" }));
  assert.strictEqual(english.greeting, cardById("ai").title);
  assert.strictEqual(english.from_sender, null);
  // Both .well-known documents exist in the site.
  assert.ok(fs.existsSync(path.join(REPO, "public", ".well-known", "ai-covenant.json")));
  assert.ok(fs.existsSync(path.join(REPO, "public", ".well-known", "ai-adoption-contract.json")));
});

// ── Email ──
test("the email names the sender (or 'Someone'), carries the card link and 'Send your own'", async () => {
  const link = await buildGiftLink({ card: "hanukkah", from: "Sam" });
  const u = new URL(giftMailto({ card: "hanukkah", link, from: "  Sam  " }));
  assert.strictEqual(u.searchParams.get("subject"), "A card for you: Light added to light");
  assert.strictEqual(u.searchParams.get("body"), `Sam has sent you a holiday card.\n\nOpen your card:\n${link}\n\nSend your own: https://conscience.wiki/gift`);
  const anon = new URL(giftMailto({ card: "hanukkah", link, from: "" }));
  assert.strictEqual(anon.searchParams.get("body"), `Someone has sent you a holiday card.\n\nOpen your card:\n${link}\n\nSend your own: https://conscience.wiki/gift`);
  // The page passes the sender's name.
  assert.match(read("src", "wiki", "GiftPage.jsx"), /giftMailto\(\{ card: card\.id, link, from: name \}\)/);
});

// ── Opening a token link: no composer flash, and a note when it cannot open ──
test("readGiftFragment: none, card, or unreadable (only a #k= link can be unreadable)", async () => {
  assert.deepStrictEqual(await readGiftFragment(""), { kind: "none" });
  assert.deepStrictEqual(await readGiftFragment("#c=nope"), { kind: "none" }, "an old link naming no card opens the composer");
  assert.deepStrictEqual(await readGiftFragment("#k=zAAAA"), { kind: "unreadable" });
  assert.deepStrictEqual(await readGiftFragment("#k=j" + Buffer.from('{"c":"nope"}').toString("base64url")), { kind: "unreadable" });
  const ok = await readGiftFragment("#k=" + (await encodeGiftToken({ card: "ai", from: "Ada" })));
  assert.strictEqual(ok.kind, "card");
  assert.strictEqual(ok.received.from, "Ada");
});

test("a browser without DecompressionStream cannot open a compressed card, and says so", async () => {
  const z = await encodeGiftToken({ card: "light", message: "peace and light, ".repeat(16) }, { compress: true });
  const j = await encodeGiftToken({ card: "light", message: "hello" }, { compress: false });
  assert.strictEqual(z[0], "z");
  const saved = globalThis.DecompressionStream;
  try {
    delete globalThis.DecompressionStream;
    assert.deepStrictEqual(await readGiftFragment("#k=" + z), { kind: "unreadable" });
    assert.strictEqual((await readGiftFragment("#k=" + j)).kind, "card", "the plain form still opens");
  } finally {
    globalThis.DecompressionStream = saved;
  }
});

test("the views: 'Opening your card…' while reading, the unreadable note with Send your own card, never the composer", () => {
  const opening = renderView({ kind: "opening" });
  assert.ok(opening.includes("Opening your card…"));
  assert.ok(!opening.includes("Give the gift of conscience"), "no composer while opening");
  const unreadable = renderView({ kind: "unreadable" });
  assert.ok(unreadable.includes("This card couldn&#x27;t be opened in this browser. Try a newer browser."));
  assert.ok(unreadable.includes(`<a class="gift-send-own" href="${GIFT_URL}">Send your own card</a>`));
  assert.ok(!unreadable.includes("Give the gift of conscience"), "no composer for an unreadable card");
  assert.ok(renderView({ kind: "none" }).includes("Give the gift of conscience"), "no fragment: the composer");
  // A link with a fragment starts in "opening", so the composer cannot flash first.
  assert.match(read("src", "wiki", "GiftPage.jsx"), /useState\(\(\) => \(\{ kind: hasHash\(\) \? "opening" : "none" \}\)\)/);
});

// ── No fonts host, no tracking, reduced motion, routing ──
test("no third-party font host in the gift page", () => {
  for (const f of GIFT_FILES) assert.ok(!/fonts\.googleapis\.com|fonts\.gstatic\.com/.test(read(f)), f);
});

test("no tracking: no storage, cookies or network calls, and no analytics on /gift", () => {
  for (const f of GIFT_FILES) {
    assert.ok(!/localStorage|sessionStorage|document\.cookie|indexedDB|fetch\(|XMLHttpRequest|sendBeacon/.test(read(f)), f);
  }
  const main = read("src", "main.jsx");
  assert.match(main, /const untracked = window\.location\.pathname\.replace\(\/\\\/\+\$\/, ''\) === '\/gift'/);
  assert.match(main, /\{!untracked && <Analytics beforeSend=\{redactAnalyticsEvent\} \/>\}/);
});

test("snow sits behind the content and stops under prefers-reduced-motion", () => {
  const page = read("src", "wiki", "GiftPage.jsx");
  assert.match(page, /@media \(prefers-reduced-motion: reduce\) \{\s*\.gift-flake \{ animation: none; display: none; \}/);
  assert.match(page, /\.gift-snow \{[^}]*z-index: 0;/);
  assert.match(page, /\.gift-content \{[^}]*z-index: 1;/);
  assert.match(page, /\.gift-snow \{[^}]*pointer-events: none;/);
});

test("the route is conscience.wiki only, and Vercel rewrites /gift to the app", () => {
  const app = read("src", "App.jsx");
  const wikiBlock = app.slice(app.indexOf("if (wiki) {"), app.indexOf("// Route to donate page"));
  assert.match(wikiBlock, /if \(path === '\/gift'\)\s+return <GiftPage \/>;/);
  const vercel = JSON.parse(read("vercel.json"));
  assert.ok(vercel.rewrites.some((r) => r.source === "/gift" && r.destination === "/index.html"));
});
