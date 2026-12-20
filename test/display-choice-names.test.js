// Commit D: every name on the Mark and in adopter email follows the display
// choice (nameIsDisplayed: opted in and not blocked). Pure page helpers, the
// confirmation response that feeds them, and both adopter emails through their
// real handlers (nodemailer stubbed; this file runs in its own process).
// Every test names the branch it exercises.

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

import { markNameFor, orgLabelFor, previewMarkName, aiMarkName } from "../src/lib/confirmPage.js";
import { confirmResponseBody } from "../api/_lib/confirmResponse.js";
import { welcomeSubject, confirmationEmailHtml } from "../api/_lib/email.js";
import { makeAdoptHandler } from "../api/adopt.js";
import { makeSendWelcomeHandler } from "../api/send-welcome.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { allowAllSends } from "./fake-claims.js";

const PERSON = "Qzy Person";
const ORG = "Qzy Organisation Ltd";
const REP = "Qzy Representative";
const BLOCKED = "Shit Example"; // an entry the display filter blocks
const REF = "UPD-2026-0044";

const response = (path, data, nameDisplayed, extra = {}) => confirmResponseBody({
  issue: { html_url: "https://example.invalid/i/1", number: 1 }, reference: REF, hash: "h", adoptionDate: "2026-11-26",
  adopterCommitment: "sha256-salted:" + "c".repeat(64), saltHex: "5a".repeat(16), prefsKey: null,
  path, tier: extra.tier || null, displayBlocked: false, nameDisplayed,
  adopterName: path === "organisation" ? data.organisationName : data.fullName, data,
});

// ── The Mark's name on the confirmation page (screen, downloads, email PNGs) ──

test("[mark, person, displayed] the person's name", () => {
  assert.strictEqual(markNameFor(response("person", { fullName: PERSON }, true)), PERSON);
});

test("[mark, person, not displayed] no name", () => {
  assert.strictEqual(markNameFor(response("person", { fullName: PERSON }, false)), "");
});

test("[mark, organisation, displayed] the ORGANISATION's name, never the representative's", () => {
  const r = response("organisation", { organisationName: ORG, representativeName: REP }, true);
  assert.strictEqual(markNameFor(r), ORG);
  assert.strictEqual(orgLabelFor(r), `Your Conscience Mark — ${ORG}`);
});

test("[mark, organisation, not displayed] no name — and the representative's never appears", () => {
  const r = response("organisation", { organisationName: ORG, representativeName: REP }, false);
  assert.strictEqual(markNameFor(r), "");
  assert.strictEqual(orgLabelFor(r), "Your Conscience Mark");
  assert.ok(!markNameFor(r).includes("Rep"));
});

test("[venture] the Mark carries the venture name only when displayed, never the representative's; no venture type", () => {
  const shown = response("person", { fullName: "Qzy Venture", representativeName: REP }, true, { tier: "venture" });
  assert.strictEqual(markNameFor(shown), "Qzy Venture");
  const hidden = response("person", { fullName: "Qzy Venture", representativeName: REP }, false, { tier: "venture" });
  assert.strictEqual(markNameFor(hidden), "");
  for (const r of [shown, hidden]) {
    assert.ok(!markNameFor(r).includes(REP));
    assert.ok(!("subTypeLabel" in r), "the venture type is no longer collected or returned");
  }
});

// ── The form's live preview ──

test("[preview, display box ticked] the typed name, or a placeholder before typing", () => {
  assert.strictEqual(previewMarkName(` ${PERSON} `, true), PERSON);
  assert.strictEqual(previewMarkName("", true), "YOUR NAME");
});

test("[preview, display box unticked] no name, whatever is typed", () => {
  assert.strictEqual(previewMarkName(PERSON, false), "");
  assert.strictEqual(previewMarkName(PERSON, undefined), "");
});

// ── The AI path's Mark ──

test("[AI mark, ordinary AI] keeps its public name", () => {
  assert.strictEqual(aiMarkName({ aiName: " Qzy Agent ", servesSingleIndividual: false }), "Qzy Agent");
});

test("[AI mark, single-individual AI] no name, on screen and in its downloads", () => {
  assert.strictEqual(aiMarkName({ aiName: "Qzy Agent", servesSingleIndividual: true }), "");
});

// ── The step-1 confirmation email ──

let ip = 0;
async function submit(data, path = "person") {
  sent.length = 0;
  const res = { statusCode: null, body: null, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
  await makeAdoptHandler()({
    method: "POST",
    headers: { "x-forwarded-for": `10.8.0.${++ip}` }, socket: {},
    body: {
      path, affirmation: true, tier: path === "organisation" ? "organisation" : "individual",
      consent: { granted: true, at: "2026-11-26T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
      email: "adopter@example.org", ageConfirmed: true, ...data,
    },
  }, res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent.length, 1);
  return sent[0];
}

test("[confirmation email, name displayed] 'Dear {name},' and the name nowhere else", async () => {
  const msg = await submit({ fullName: PERSON, display: true });
  assert.ok(msg.html.includes(`Dear ${PERSON},`));
  assert.strictEqual(msg.html.split(PERSON).length - 1, 1, "only in the greeting");
  assert.ok(msg.html.includes("You are one step from adopting the Covenant.</p>"), "the line carries no name");
  assert.ok(!msg.subject.includes(PERSON));
});

test("[confirmation email, name not displayed] 'Dear Adopter,' and no name anywhere", async () => {
  const msg = await submit({ fullName: PERSON, display: false });
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes("Qzy"));
});

test("[confirmation email, opted in but blocked] 'Dear Adopter,' — the blocked name is never sent", async () => {
  const msg = await submit({ fullName: BLOCKED, display: true });
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes(BLOCKED));
});

test("[confirmation email, organisation not displayed] no organisation or representative name", async () => {
  const msg = await submit({
    organisationName: ORG, representativeName: REP, representativeRole: "Director",
    orgType: "unregistered", size: "1-10", display: false,
  }, "organisation");
  assert.ok(msg.html.includes("Dear Adopter,"));
  assert.ok(!JSON.stringify(msg).includes("Qzy"));
});

test("[confirmation email template] the greeting is the only place a passed name can appear", () => {
  const html = confirmationEmailHtml({ confirmUrl: "https://example.invalid/c", greetingName: PERSON });
  assert.strictEqual(html.split(PERSON).length - 1, 1);
});

test("[confirmation email text] pinned, in order, and the old sentence is gone", () => {
  const url = "https://example.invalid/adopt/confirm#token=t";
  const html = confirmationEmailHtml({ confirmUrl: url });
  const pinned = [
    "Dear Adopter,",
    "You are one step from adopting the Covenant.",
    "To complete your adoption, confirm this was you.",
    "Confirm my adoption →",
    "If the button does not work, paste this into your browser:",
    "When you confirm:",
    "Your adoption is recorded on the public ledger under a reference number. Your name is shown publicly beside your adoption, and on your Conscience Mark, only if you chose to show it.",
    "The page that opens shows your Conscience Mark and your salt. The salt is shown once, so keep a copy. It lets you prove the record is yours.",
    "A welcome email follows with your Conscience Mark and a link to manage your preferences.",
    "The link is valid for 24 hours and can be used once. If you did not ask to adopt, ignore this email and no adoption is recorded.",
  ];
  let at = -1;
  for (const s of pinned) {
    const i = html.indexOf(s);
    assert.ok(i > at, `"${s}" present and in order`);
    at = i;
  }
  assert.ok(html.includes(url), "the paste-this-link fallback carries the link");
  assert.ok(!html.includes("one step from entering the Covenant"), "the old sentence is gone");
  // The shared header/footer (shell) carry the Foundation's full name; the
  // body text itself says "the Covenant" — deliberately.
  const body = html.slice(html.indexOf("Dear Adopter,"), html.indexOf("no adoption is recorded.") + "no adoption is recorded.".length);
  assert.ok(!body.includes("Universal Primary Directive"), "this first email's body says 'the Covenant' — deliberately");
});

// ── The welcome email's subject ──

test("[welcome subject] 'Welcome to the Universal Primary Directive — {reference}', no name", async () => {
  assert.strictEqual(welcomeSubject(REF), `Welcome to the Universal Primary Directive — ${REF}`);
  sent.length = 0;
  const token = signToken({ path: "person", date: "2026-11-26", tier: null, data: { fullName: PERSON, email: "adopter@example.org", display: true }, consent: null });
  const res = { statusCode: null, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
  await makeSendWelcomeHandler({ claims: allowAllSends })({ method: "POST", body: { token, reference: REF } }, res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent[0].subject, `Welcome to the Universal Primary Directive — ${REF}`);
  assert.ok(!sent[0].subject.includes(PERSON), "even when the name is displayed, the subject carries none");
});
