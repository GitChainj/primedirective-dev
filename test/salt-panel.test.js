// The adopter's salt: shown once on the confirmation page, never emailed.
//
// The panel's text and visibility, and the request body the page sends to
// /api/send-welcome, are pure (src/lib/confirmPage.js). The welcome email is
// checked end to end through the real send-welcome handler with nodemailer
// stubbed (this file runs in its own process under node --test).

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
import { welcomeEmailHtml } from "../api/_lib/email.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { SALT_PANEL, saltPanelParagraph, showSaltPanel, welcomeRequestBody } from "../src/lib/confirmPage.js";
import { confirmResponseBody } from "../api/_lib/confirmResponse.js";

const SALT = "5a".repeat(16);
const COMMITMENT = "sha256-salted:" + "c".repeat(64);
const REF = "UPD-2026-0043";
const RESULT = {
  path: "person", reference: REF, issueUrl: "https://example.invalid/i/1",
  salt: SALT, adopter_commitment: COMMITMENT, commitment_recipe: "UPD-ADOPTER-v1",
  prefs_key: "a".repeat(64), name_displayed: false,
};

// ── The panel text ──

test("[salt panel, name not displayed] the email block's wording, unchanged", () => {
  assert.strictEqual(
    saltPanelParagraph({ nameDisplayed: false, recipe: "UPD-ADOPTER-v1" }),
    "Keep this salt. It is your copy. With it you can prove this record is yours (recipe UPD-ADOPTER-v1); without it, nothing public links the record to your name. We hold an encrypted copy so we can honour an erasure request — deleting it is how your name is erased.",
  );
  assert.strictEqual(SALT_PANEL.heading, "Your public record is a commitment, not your name.");
  assert.strictEqual(SALT_PANEL.commitmentLabel, "Adopter commitment");
  assert.strictEqual(SALT_PANEL.saltLabel, "Your salt");
});

test("[salt panel, name displayed] the false sentence is replaced by the display wording", () => {
  const text = saltPanelParagraph({ nameDisplayed: true, recipe: "UPD-ADOPTER-v1" });
  assert.ok(!text.includes("without it, nothing public links"), "the claim false for a displayed name is gone");
  assert.ok(text.includes("Your name is shown publicly beside your adoption because you chose to display it. If you later hide it, nothing public links the record to your name without this salt."));
  assert.ok(text.startsWith("Keep this salt. It is your copy. With it you can prove this record is yours (recipe UPD-ADOPTER-v1)."));
  assert.ok(text.endsWith("We hold an encrypted copy so we can honour an erasure request — deleting it is how your name is erased."));
});

// ── When the panel shows ──

test("[salt panel visibility] person and organisation with a salt: shown", () => {
  assert.strictEqual(showSaltPanel(RESULT), true);
  assert.strictEqual(showSaltPanel({ ...RESULT, path: "organisation" }), true);
});

test("[salt panel visibility] ai-system, a missing salt or commitment, or no result: hidden", () => {
  assert.strictEqual(showSaltPanel({ ...RESULT, path: "ai-system" }), false, "never on the AI path");
  assert.strictEqual(showSaltPanel({ ...RESULT, salt: undefined }), false);
  assert.strictEqual(showSaltPanel({ ...RESULT, salt: "" }), false);
  assert.strictEqual(showSaltPanel({ ...RESULT, adopter_commitment: undefined }), false);
  assert.strictEqual(showSaltPanel(null), false);
});

// ── The confirmation response carries what the panel needs ──
// api/adopt-confirm returns confirmResponseBody(...) (the handler builds its own
// Octokit and cannot be called here), so its output is what the page receives.

const confirmArgs = (path, data) => ({
  issue: { html_url: "https://example.invalid/i/5", number: 5 },
  reference: REF, hash: "h", adoptionDate: "2026-11-26",
  adopterCommitment: COMMITMENT, saltHex: SALT, prefsKey: "a".repeat(64),
  path, tier: null, displayBlocked: false, nameDisplayed: false,
  adopterName: "Qzs Name", data,
});

test("[confirmation response, person] carries path, salt and commitment — the panel shows", () => {
  const body = confirmResponseBody(confirmArgs("person", { fullName: "Qzs Name", email: "p@example.org" }));
  assert.strictEqual(body.path, "person");
  assert.strictEqual(body.salt, SALT);
  assert.strictEqual(body.adopter_commitment, COMMITMENT);
  assert.strictEqual(showSaltPanel(body), true);
});

test("[confirmation response, organisation] carries path, salt and commitment — the panel shows", () => {
  const body = confirmResponseBody(confirmArgs("organisation", { organisationName: "Qzs Org", email: "o@example.org", orgType: "registered-company" }));
  assert.strictEqual(body.path, "organisation");
  assert.strictEqual(showSaltPanel(body), true);
});

// ── The page never forwards the salt ──

test("[welcome request body] carries no salt, commitment or recipe", () => {
  const body = welcomeRequestBody({ token: "t", reference: REF, result: RESULT, attachments: [] });
  assert.deepStrictEqual(Object.keys(body).sort(), ["attachments", "issueUrl", "prefsKey", "reference", "token"]);
  const text = JSON.stringify(body);
  assert.ok(!text.includes(SALT), "the salt value appears nowhere");
  assert.ok(!text.includes(COMMITMENT));
});

// ── The welcome email cannot contain a salt, whatever it is passed ──

test("[welcome email, salt passed to the template] no salt rendered", () => {
  const html = welcomeEmailHtml({ reference: REF, saltHex: SALT, adopterCommitment: COMMITMENT, commitmentRecipe: "UPD-ADOPTER-v1", salt: SALT });
  assert.ok(!html.includes(SALT));
  assert.ok(!html.includes(COMMITMENT));
  assert.ok(!html.includes("Your salt"));
});

test("[welcome email, salt posted to /api/send-welcome] no salt in the sent message", async () => {
  sent.length = 0;
  const token = signToken({
    path: "person", date: "2026-11-26", tier: null,
    data: { fullName: "Qzs Person", email: "adopter@example.org" },
    consent: { granted: true, at: "2026-11-26T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
  });
  const res = { statusCode: null, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
  await handler({ method: "POST", body: { token, reference: REF, saltHex: SALT, salt: SALT, adopterCommitment: COMMITMENT, commitmentRecipe: "UPD-ADOPTER-v1" } }, res);
  assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
  assert.strictEqual(sent.length, 1);
  const msg = JSON.stringify(sent[0]);
  assert.ok(!msg.includes(SALT), "the salt never reaches the message");
  assert.ok(!msg.includes(COMMITMENT));
});
