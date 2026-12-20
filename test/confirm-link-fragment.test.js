// The adoption confirmation link carries its token in the fragment,
// /adopt/confirm#token=…, never the query string. The token holds the adopter's
// name and email in a readable payload; a fragment is never sent to the server,
// so it never reaches Vercel's request logs or a Referer header. This pins the
// email link and the page together: the link the REAL handler sends is read back
// by the page's own helper, and the page clears the fragment before it POSTs.
// Clean break: a ?token= link is not read.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";
process.env.VERIFY_CHALLENGE_SECRET = process.env.VERIFY_CHALLENGE_SECRET || "test-challenge-secret-0000000000";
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

const { default: handler } = await import("../api/adopt.js");
const { verifyToken } = await import("../api/_lib/adoptToken.js");
const { tokenFromHash } = await import("../src/lib/confirmPage.js");

const REPO = path.resolve(import.meta.dirname, "..");

function fakeRes() {
  return {
    statusCode: null,
    body: null,
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

test("the link the handler emails puts the token in the fragment, and the page's helper reads it back", async () => {
  sent.length = 0;
  const body = {
    path: "person",
    affirmation: true,
    tier: "individual",
    consent: { granted: true, at: "2026-12-05T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
    fullName: "Fragment Adopter",
    email: "fragment@example.org",
    countryRegion: "Canada",
    ageConfirmed: true,
  };
  const res = fakeRes();
  await handler({ method: "POST", body, headers: { "x-forwarded-for": "10.9.0.2" }, socket: {} }, res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent.length, 1);

  const hrefs = [...sent[0].html.matchAll(/href="([^"]*\/adopt\/confirm[^"]*)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
  assert.ok(hrefs.length >= 1, "the email carries the confirm link");
  for (const href of hrefs) {
    const u = new URL(href);
    assert.strictEqual(u.pathname, "/adopt/confirm");
    assert.strictEqual(u.search, "", "nothing in the query string");
    const token = tokenFromHash(u.hash);
    assert.ok(token, "the page's helper finds the token");
    const v = verifyToken(token);
    assert.ok(v.ok, v.reason);
    assert.strictEqual(v.payload.data.email, "fragment@example.org");
  }
  assert.ok(!/\/adopt\/confirm\?/.test(sent[0].html), "no ?token= link anywhere in the email");
});

test("tokenFromHash reads #token= only; a query string or an empty hash gives no token", () => {
  assert.strictEqual(tokenFromHash("#token=abc.def"), "abc.def");
  assert.strictEqual(tokenFromHash("token=abc.def"), "", "only a fragment (#…) is read");
  assert.strictEqual(tokenFromHash(`#token=${encodeURIComponent("a-b_c.d")}`), "a-b_c.d");
  assert.strictEqual(tokenFromHash(""), "");
  assert.strictEqual(tokenFromHash("#"), "");
  assert.strictEqual(tokenFromHash("?token=abc"), "", "clean break: a query string is not read");
  assert.strictEqual(tokenFromHash(undefined), "");
});

test("the page reads the fragment, clears it, and only then POSTs; it no longer reads the query string", () => {
  const src = fs.readFileSync(path.join(REPO, "src", "AdoptConfirm.jsx"), "utf8");
  assert.ok(!/location\.search/.test(src), "the token is not read from the query string");
  const read = src.indexOf("tokenFromHash(window.location.hash)");
  const clear = src.indexOf('window.history.replaceState(null, "", window.location.pathname)');
  const post = src.indexOf('fetch("/api/adopt-confirm"');
  assert.ok(read > 0 && clear > 0 && post > 0, "all three are present");
  assert.ok(read < clear && clear < post, "read, then clear, then POST");
});
