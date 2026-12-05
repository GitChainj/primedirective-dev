// 3d-c-a: the welcome email carries a preferences link built from the adopter's
// prefs_key, and the two invariants hold under adversarial input:
//   condition 1 — send-welcome NEVER derives prefs_key server-side. A request with
//     a reference but no key produces NO working link; the server computes none.
//   condition 2 — the mail goes ONLY to the address on the VERIFIED token, never to
//     a destination supplied in the request body.
//
// The email send is intercepted by stubbing nodemailer's createTransport on the
// shared default export, so the sent message (and its html) is captured.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";

process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";
process.env.SMTP_HOST = "smtp.test";
process.env.SMTP_PORT = "587";
process.env.SMTP_USER = "u";
process.env.SMTP_PASS = "p";
process.env.SMTP_FROM = "UPD <no-reply@test>";

import nodemailer from "nodemailer";
const sent = [];
nodemailer.createTransport = () => ({
  sendMail: async (msg) => { sent.push(msg); return { messageId: "test" }; },
  verify: async () => true,
});

import { makeSendWelcomeHandler } from "../api/send-welcome.js";
import { allowAllSends } from "./fake-claims.js";
// The send cap is tested in test/confirm-single-use.test.js; here every send is allowed.
const handler = makeSendWelcomeHandler({ claims: allowAllSends });
import { welcomeEmailHtml } from "../api/_lib/email.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { readLinkFromHash } from "../src/lib/preferencesPage.js";

const KEY = "a".repeat(64); // a well-formed prefs_key (HMAC-SHA256 hex)
const REF = "UPD-2026-0007";
// Any preferences link at all, in either form: the absence checks below must not
// pass merely because the link changed shape.
const ANY_PREFS_LINK = /\/preferences[?#]/;

// The preferences link(s) in a rendered email, as URLs (button href and the
// printed copy), with the HTML escaping of '&' undone.
function prefsLinks(html) {
  return [...html.matchAll(/https?:\/\/[^\s"<]*\/preferences[^\s"<]*/g)].map((m) => new URL(m[0].replace(/&amp;/g, "&")));
}

const fakeReq = (body) => ({ method: "POST", body });
function fakeRes() {
  return { statusCode: null, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
}
const personToken = (email = "adopter@example.org") =>
  signToken({
    path: "person", date: "2026-11-15", tier: "individual",
    data: { fullName: "Adopter A", email },
    consent: { granted: true, at: "2026-11-15T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
  });

// ── welcomeEmailHtml (pure) ──
test("welcomeEmailHtml renders a preferences link ONLY when a prefs_key is present", () => {
  const withKey = welcomeEmailHtml({ reference: REF, prefsKey: KEY });
  // The '&' between params is HTML-escaped to '&amp;' in the rendered email, so
  // assert the ref and key parts separately rather than a literal '&'.
  assert.ok(withKey.includes(`/preferences#ref=${REF}`), "link carries the reference, in the fragment");
  assert.ok(withKey.includes(`key=${KEY}`), "link carries the prefs_key");
  assert.ok(!withKey.includes("/preferences?"), "never in a query string");
  assert.ok(withKey.includes("Keep this email. It is your key to managing your adoption."), "keep-this line present");
  assert.ok(/please don'?t forward it/.test(withKey), "the don't-forward warning is present");

  const noKey = welcomeEmailHtml({ reference: REF });
  assert.ok(!ANY_PREFS_LINK.test(noKey), "no key -> no preferences link at all");
});

// ── cross-check: the link the email builds is the link the page reads ──
test("the email's preferences link is /preferences with an empty query, and the page's own reader gets back the exact ref and key", () => {
  const html = welcomeEmailHtml({ reference: REF, prefsKey: KEY });
  const links = prefsLinks(html);
  assert.strictEqual(links.length, 2, "the button and the printed copy");
  for (const u of links) {
    assert.strictEqual(u.pathname, "/preferences", "the path the page is routed at");
    assert.strictEqual(u.search, "", "nothing in the query string, so nothing reaches the request logs");
    assert.deepStrictEqual(readLinkFromHash(u.hash), { ref: REF, key: KEY }, "src/lib/preferencesPage.js reads the same names");
  }
});

// ── condition 1 (adversarial): the server never derives a key ──
test("condition 1: a request with a reference but NO prefs_key produces no preferences link", async () => {
  sent.length = 0;
  const res = fakeRes();
  await handler(fakeReq({ token: personToken(), reference: REF }), res); // deliberately no prefsKey
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent.length, 1);
  assert.ok(!ANY_PREFS_LINK.test(sent[0].html), "no link was fabricated from the reference alone");
});

test("condition 1: a malformed prefs_key is dropped (no link); a well-formed one yields a link with that exact key", async () => {
  sent.length = 0;
  await handler(fakeReq({ token: personToken(), reference: REF, prefsKey: "not-hex" }), fakeRes());
  assert.ok(!ANY_PREFS_LINK.test(sent[sent.length - 1].html), "malformed key -> no link");

  await handler(fakeReq({ token: personToken(), reference: REF, prefsKey: KEY }), fakeRes());
  const html = sent[sent.length - 1].html;
  assert.ok(html.includes(`/preferences#ref=${REF}`) && html.includes(`key=${KEY}`), "valid key -> link with that key");
  for (const u of prefsLinks(html)) {
    assert.deepStrictEqual(readLinkFromHash(u.hash), { ref: REF, key: KEY }, "the sent email's link reads back on the page");
  }
});

// ── condition 2 (adversarial): stored address only ──
test("condition 2: a destination supplied in the request body is ignored — mail goes to the verified-token address", async () => {
  sent.length = 0;
  const res = fakeRes();
  await handler(fakeReq({
    token: personToken("adopter@example.org"), reference: REF, prefsKey: KEY,
    to: "attacker@evil.com", email: "attacker@evil.com", destination: "attacker@evil.com",
  }), res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent[0].to, "adopter@example.org", "sent to the token's address, not the supplied one");
  assert.ok(!JSON.stringify(sent[0]).includes("attacker@evil.com"), "the supplied destination never reaches the message");
});

// ── format contract (item 3a), LOCAL HALF ONLY ──
test("the validator accepts a key of the shape the service is documented to mint — local reproduction, does NOT detect service-side drift", async () => {
  // upd-signing-service derivePrefsKey cannot be imported (separate repo, CommonJS,
  // module-private), so this reproduces the documented shape locally: HMAC-SHA256
  // hex, 64 lowercase chars.
  //
  // WHAT THIS PROVES: a key of that shape passes the validator and yields a link.
  // WHAT IT CANNOT PROVE: that the service still mints that shape. The algorithm is
  // reimplemented here, so this test and the validator encode the same assumption
  // and can never disagree. If the service switched encoding, this stays green while
  // every adopter silently loses their preferences link.
  //
  // The real cross-repo pin is the assertion on derivePrefsKey's output in
  // upd-signing-service. This is the local half.
  const serviceShapedKey = crypto.createHmac("sha256", "any-secret").update(REF).digest("hex");
  assert.match(serviceShapedKey, /^[0-9a-f]{64}$/, "the shape is 64 lowercase hex");
  sent.length = 0;
  await handler(fakeReq({ token: personToken(), reference: REF, prefsKey: serviceShapedKey }), fakeRes());
  assert.ok(sent[sent.length - 1].html.includes(`key=${serviceShapedKey}`), "a service-shaped key passes the validator and yields a link");
});
