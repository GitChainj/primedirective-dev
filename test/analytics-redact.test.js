// Decision 4 of the /preferences and /unsubscribe plan: no key or reference from
// those pages' links, and no adoption confirmation token (it carries the
// adopter's name and email), ever reaches Vercel Analytics. The redaction drops
// the query string and the fragment on those three paths.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { redactAnalyticsEvent } from "../src/lib/analyticsRedact.js";

const REPO = path.resolve(import.meta.dirname, "..");
const KEY = "k".repeat(43);
const REF = "UPD-2026-0042";

test("on /preferences and /unsubscribe, no key or ref remains — fragment or query, absolute or relative", () => {
  for (const p of ["/preferences", "/unsubscribe", "/preferences/", "/unsubscribe/"]) {
    for (const url of [
      `https://primedirective.dev${p}#ref=${REF}&key=${KEY}`,
      `https://primedirective.dev${p}?ref=${REF}&key=${KEY}`,
      `https://primedirective.dev${p}?ref=${REF}#key=${KEY}`,
      `${p}#ref=${REF}&key=${KEY}`,
      `${p}?ref=${REF}&key=${KEY}`,
    ]) {
      for (const type of ["pageview", "event"]) {
        const out = redactAnalyticsEvent({ type, url });
        assert.ok(out, url);
        assert.strictEqual(out.type, type);
        assert.ok(!out.url.includes(KEY), `key gone: ${url}`);
        assert.ok(!out.url.includes(REF), `ref gone: ${url}`);
        assert.ok(!/[?#]/.test(out.url), `no query or fragment: ${out.url}`);
        assert.ok(out.url.endsWith(p), out.url);
      }
    }
  }
});

test("on /adopt/confirm, no token remains — fragment or query, absolute or relative", () => {
  const TOKEN = "eyJuYW1lIjoiVGVzdCBBZG9wdGVyIiwiZW1haWwiOiJ0QGV4YW1wbGUub3JnIn0.c2ln";
  for (const p of ["/adopt/confirm", "/adopt/confirm/"]) {
    for (const url of [
      `https://primedirective.dev${p}?token=${TOKEN}`,
      `https://primedirective.dev${p}#token=${TOKEN}`,
      `${p}?token=${TOKEN}`,
      `${p}#token=${TOKEN}`,
    ]) {
      for (const type of ["pageview", "event"]) {
        const out = redactAnalyticsEvent({ type, url });
        assert.ok(out, url);
        assert.strictEqual(out.type, type);
        assert.ok(!out.url.includes(TOKEN), `token gone: ${url}`);
        assert.ok(!/[?#]/.test(out.url), `no query or fragment: ${out.url}`);
        assert.ok(out.url.endsWith(p), out.url);
      }
    }
  }
});

test("other paths pass through unchanged, the same object", () => {
  for (const url of [
    "https://primedirective.dev/",
    "https://primedirective.dev/adopt?path=person",
    "https://primedirective.dev/verify/UPD-2026-0042",
    "https://conscience.wiki/ledger#UPD-2026-0042",
    "https://primedirective.dev/preferences-help?x=1",
    "https://primedirective.dev/adopt/confirmed?x=1",
  ]) {
    const ev = { type: "pageview", url };
    assert.strictEqual(redactAnalyticsEvent(ev), ev, url);
  }
});

test("main.jsx wires the redaction into <Analytics beforeSend>", () => {
  const src = fs.readFileSync(path.join(REPO, "src", "main.jsx"), "utf8");
  assert.match(src, /import \{ redactAnalyticsEvent \} from '\.\/lib\/analyticsRedact\.js'/);
  assert.match(src, /<Analytics beforeSend=\{redactAnalyticsEvent\} \/>/);
  assert.ok(!/<Analytics \/>/.test(src), "no unredacted Analytics");
});
