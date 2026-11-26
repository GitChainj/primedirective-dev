// Adopter names in private and outbound mail.
//
// 1. The private consent record (steward mailbox) carries NO name on the person
//    and organisation paths, whatever the display choice: a name kept in a
//    mailbox sits outside the salt store, where crypto-erasure cannot reach it.
// 2. The welcome email names the adopter ONLY in its greeting, and only when the
//    name is displayed (opted in AND not blocked — nameIsDisplayed, the same
//    condition as the ledger and the Mark). Otherwise "Dear Adopter,". Never in
//    the subject, never in the headline "Welcome to the Universal Primary
//    Directive.", never elsewhere.
//
// The send is intercepted by stubbing nodemailer's createTransport (this file
// runs in its own process under node --test).

import test from "node:test";
import assert from "node:assert";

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
import { consentRecordHtml } from "../api/_lib/email.js";
import { nameIsDisplayed } from "../api/_lib/adoptionCore.js";
import { signToken } from "../api/_lib/adoptToken.js";

const REF = "UPD-2026-0042";
const PERSON = "Adopter Qzw Person";
const ORG = "Qzw Organisation Ltd";
const BLOCKED = "Shit Example"; // an entry the display filter blocks (see display-name-filter.test.js)
const CONSENT = { granted: true, at: "2026-11-25T00:00:00Z", disclosureVersion: "consent-disclosure-1.3", identityClass: "public_name" };

const fakeReq = (body) => ({ method: "POST", body });
function fakeRes() {
  return { statusCode: null, body: null, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
}
const token = (path, data) => signToken({ path, date: "2026-11-25", tier: null, data: { email: "adopter@example.org", ...data }, consent: CONSENT });

async function welcome(path, data) {
  sent.length = 0;
  const res = fakeRes();
  await handler(fakeReq({ token: token(path, data), reference: REF }), res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent.length, 1);
  return sent[0];
}
const count = (hay, needle) => hay.split(needle).length - 1;

// ── The welcome email greeting ──

test("[welcome, person, name displayed] greets by name, and the name appears nowhere else", async () => {
  const msg = await welcome("person", { fullName: PERSON, display: true });
  assert.ok(msg.html.includes(`Dear ${PERSON},`));
  assert.strictEqual(count(msg.html, PERSON), 1, "the greeting is the only place the name appears");
  assert.ok(msg.html.includes("<strong>Welcome to the Universal Primary Directive.</strong>"), "the headline carries no name");
  assert.ok(!msg.html.includes("Welcome to the Covenant"), "the old headline is gone from the body");
  assert.ok(!msg.subject.includes(PERSON), "no name in the subject");
});

test("[welcome, organisation, name displayed] greets by the organisation's name only there", async () => {
  const msg = await welcome("organisation", { organisationName: ORG, display: true });
  assert.ok(msg.html.includes(`Dear ${ORG},`));
  assert.strictEqual(count(msg.html, ORG), 1);
  assert.ok(!msg.subject.includes(ORG));
});

test("[welcome, person, name not displayed] greets 'Dear Adopter,' and names nobody", async () => {
  const msg = await welcome("person", { fullName: PERSON, display: false });
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes("Qzw"), "no part of the name anywhere in the message");
});

test("[welcome, organisation, name not displayed] greets 'Dear Adopter,' and names nobody", async () => {
  const msg = await welcome("organisation", { organisationName: ORG, representativeName: "Rep Qzw", display: false });
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes("Qzw"));
});

test("[welcome, display opted in but name blocked] greets 'Dear Adopter,' — the blocked name is never sent", async () => {
  const msg = await welcome("person", { fullName: BLOCKED, display: true });
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes(BLOCKED));
});

// ── The one display condition ──

test("[nameIsDisplayed] true only when opted in AND not blocked, and never for an AI", () => {
  assert.strictEqual(nameIsDisplayed("person", { fullName: PERSON, display: true }), true);
  assert.strictEqual(nameIsDisplayed("person", { fullName: PERSON, display: false }), false);
  assert.strictEqual(nameIsDisplayed("person", { fullName: PERSON }), false, "absent is off");
  assert.strictEqual(nameIsDisplayed("person", { fullName: BLOCKED, display: true }), false);
  assert.strictEqual(nameIsDisplayed("ai-system", { aiName: "Some AI", display: true }), false);
});

// ── The private consent record ──

test("[consent record, person] carries no name, whatever is passed and whatever the display choice", () => {
  const html = consentRecordHtml({ reference: REF, path: "person", adopterName: PERSON, operatorName: "Op Qzw", consent: CONSENT });
  assert.ok(!html.includes("Qzw"), "no adopter or operator name on the person path");
  assert.ok(!html.includes("Adopter (as recorded)"));
  for (const field of [REF, "person", CONSENT.at, CONSENT.disclosureVersion, CONSENT.identityClass]) {
    assert.ok(html.includes(field), `keeps ${field}`);
  }
});

test("[consent record, organisation] carries no name, whatever is passed", () => {
  const html = consentRecordHtml({ reference: REF, path: "organisation", adopterName: ORG, consent: CONSENT });
  assert.ok(!html.includes("Qzw"));
  assert.ok(!html.includes("Adopter (as recorded)"));
});
