// End-to-end through the REAL api/adopt.js handler: a human submission with the
// three opt-in boxes ticked must carry remind / updates / display into the
// signed confirmation token the handler issues. adopt.js destructures the body
// as `const { path, affirmation, tier, consent, ...data } = body` and signs
// `data` WHOLE, so nothing should drop the opt-ins — this proves it at the
// handler, not just the token helper.
//
// The handler emits the token only inside the confirmation email. We capture it
// without touching any source by stubbing nodemailer's createTransport on the
// shared default export (api/_lib/email.js holds the same object), so the send
// is intercepted and the message — which contains the confirm URL — is captured.

import test from "node:test";
import assert from "node:assert";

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

import handler from "../api/adopt.js";
import { verifyToken } from "../api/_lib/adoptToken.js";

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

test("the adopt handler carries the three ticked boxes into the confirmation token it issues", async () => {
  sent.length = 0;
  const body = {
    path: "person",
    affirmation: true,
    tier: "individual",
    consent: { granted: true, at: "2026-10-27T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
    fullName: "Opt Adopter",
    email: "opt@example.org",
    countryRegion: "Canada",
    remind: true,
    updates: true,
    display: true,
    ageConfirmed: true,
  };
  const res = fakeRes();
  await handler({ method: "POST", body, headers: { "x-forwarded-for": "10.9.0.1" }, socket: {} }, res);

  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(res.body.pending, true);
  assert.strictEqual(sent.length, 1, "exactly one confirmation email");

  // Recover the token from the confirm URL in the email the handler sent.
  const m = sent[0].html.match(/\/adopt\/confirm#token=([A-Za-z0-9\-_.]+)/);
  assert.ok(m, "the email carries a confirm URL with a token");
  const token = decodeURIComponent(m[1]);

  const v = verifyToken(token);
  assert.ok(v.ok, v.reason);
  assert.strictEqual(v.payload.data.remind, true, "remind survived into the token");
  assert.strictEqual(v.payload.data.updates, true, "updates survived into the token");
  assert.strictEqual(v.payload.data.display, true, "display survived into the token");
  assert.strictEqual(v.payload.data.email, "opt@example.org");
});
