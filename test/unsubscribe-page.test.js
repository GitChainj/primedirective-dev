// src/lib/unsubscribePage.js and src/Unsubscribe.jsx — /unsubscribe (3d-c-c).
// Plan: ~/Stewards-Desk/plans/preferences-unsubscribe-plan.md (decisions 2, 5, 7).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import {
  UNSUB_TEXT, UNSUB_ERRORS, unsubscribeOutcome, unsubscribe, readLinkFromHash, stripLinkFromUrl,
} from "../src/lib/unsubscribePage.js";
import * as prefs from "../src/lib/preferencesPage.js";

const REPO = path.resolve(import.meta.dirname, "..");
const REF = "UPD-2026-0042";
const KEY = "u".repeat(64);

test("each status maps to its approved message (decision 7: our own 400 is the incomplete link)", () => {
  assert.deepStrictEqual(unsubscribeOutcome(200, REF), { kind: "done" });
  assert.strictEqual(unsubscribeOutcome(400, REF).text, "This unsubscribe link is incomplete. Please use the link from the email you received.");
  assert.strictEqual(unsubscribeOutcome(403, REF).text, "This unsubscribe link isn't valid. Please use the link from the email you received.");
  assert.strictEqual(unsubscribeOutcome(404, REF).text, `We hold no email preferences for adoption ${REF}, so you won't receive reminders or updates about it.`);
  assert.strictEqual(unsubscribeOutcome(429, REF).text, "Too many attempts. Please wait a minute and try again.");
  for (const s of [502, 503, 504, 500, 0]) {
    assert.strictEqual(unsubscribeOutcome(s, REF).text,
      "We couldn't unsubscribe you just now. Please try again later. You can also write to privacy@primedirective.dev and ask us to remove you.", String(s));
  }
});

test("the click sends one POST to our proxy, with the key in the body and never in the URL", async () => {
  const calls = [];
  const out = await unsubscribe({ ref: REF, key: KEY }, async (url, opts) => { calls.push({ url, opts }); return { status: 200 }; });
  assert.deepStrictEqual(out, { kind: "done" });
  assert.strictEqual(calls.length, 1);
  assert.strictEqual(calls[0].url, "/api/adopter-unsubscribe");
  assert.ok(!calls[0].url.includes(KEY));
  assert.strictEqual(calls[0].opts.method, "POST");
  assert.deepStrictEqual(JSON.parse(calls[0].opts.body), { ref: REF, unsub_key: KEY });
});

test("a network failure gives the 5xx message, never success", async () => {
  const out = await unsubscribe({ ref: REF, key: KEY }, async () => { throw new TypeError("offline"); });
  assert.deepStrictEqual(out, { kind: "error", text: UNSUB_ERRORS.unavailable });
});

test("nothing is sent before the click: the page has no effect, and its only request is in the click handler", () => {
  const src = fs.readFileSync(path.join(REPO, "src", "Unsubscribe.jsx"), "utf8");
  assert.ok(!/useEffect|useLayoutEffect/.test(src), "no effect runs on load");
  assert.ok(!/fetch\(/.test(src), "the page makes no request of its own");
  const calls = [...src.matchAll(/unsubscribe\(link\)/g)];
  assert.strictEqual(calls.length, 1, "one call to the request");
  const handler = /const onClick = async \(\) => \{([\s\S]*?)\n  \};/.exec(src);
  assert.ok(handler && handler[1].includes("unsubscribe(link)"), "and it is inside the click handler");
  assert.match(src, /onClick=\{onClick\}/);
});

test("the key is taken out of the URL, with the same helpers as /preferences", () => {
  assert.strictEqual(readLinkFromHash, prefs.readLinkFromHash);
  assert.strictEqual(stripLinkFromUrl, prefs.stripLinkFromUrl);
  assert.deepStrictEqual(readLinkFromHash(`#ref=${REF}&key=${KEY}`), { ref: REF, key: KEY });
  assert.strictEqual(readLinkFromHash(`?ref=${REF}&key=${KEY}`), null, "a query string is not read");
  const calls = [];
  stripLinkFromUrl({ location: { pathname: "/unsubscribe", hash: `#ref=${REF}&key=${KEY}`, search: "" }, history: { replaceState: (...a) => calls.push(a) } });
  assert.deepStrictEqual(calls, [[null, "", "/unsubscribe"]]);
  const src = fs.readFileSync(path.join(REPO, "src", "Unsubscribe.jsx"), "utf8");
  assert.match(src, /readLinkFromHash\(window\.location\.hash\);\s*stripLinkFromUrl\(window\);/, "read, then cleared at once");
});

test("the page wording is the approved text", () => {
  assert.strictEqual(UNSUB_TEXT.title, "Unsubscribe");
  assert.strictEqual(UNSUB_TEXT.intro(REF), `This stops reminders and stewardship updates for adoption ${REF}, and erases the email address we hold for it. Your adoption and its public record do not change.`);
  assert.strictEqual(UNSUB_TEXT.button, "Unsubscribe");
  assert.strictEqual(UNSUB_TEXT.working, "Unsubscribing…");
  assert.strictEqual(UNSUB_TEXT.successHeading, "You're unsubscribed");
  assert.strictEqual(UNSUB_TEXT.successBody(REF), `We won't email you about adoption ${REF} again, and your address has been erased. To turn emails back on, use the preferences link in your welcome email.`);
  assert.strictEqual(UNSUB_ERRORS.missing, "This unsubscribe link is incomplete. Please use the link from the email you received.");
});
