// api/_lib/email.js
//
// Transactional email for the adoption flow, sent over Proton SMTP submission
// (nodemailer, STARTTLS on port 587): the confirmation email (step 1, D4), the
// private steward verification email (D3 + Additions 2/3), and the welcome pack
// with the Seal/Mark PNGs (D5). Templates are plain, self-contained inline-HTML
// in the project's reverent voice — deep navy and gold, no marketing. Every
// send is wrapped so a mail failure never blocks an adoption from being recorded.

import nodemailer from "nodemailer";

const FROM = process.env.SMTP_FROM;
const STEWARD = process.env.ADOPT_STEWARD_EMAIL || "human@primedirective.dev";
export const SITE_URL = (process.env.SITE_URL || "https://primedirective.dev").replace(/\/+$/, "");

let _transport = null;
function transport() {
  if (_transport) return _transport;
  const host = process.env.SMTP_HOST;
  if (!host) throw new Error("SMTP_HOST is not configured");
  _transport = nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT),
    secure: false,        // port 587 uses STARTTLS, not implicit TLS
    requireTLS: true,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return _transport;
}

// Single send path. On failure, log a sanitised message only — never the
// transport config or the auth object, so SMTP_PASS can never reach a log. The
// error is re-thrown so each caller keeps its own "a mail failure never blocks
// an adoption" handling.
async function send(message) {
  try {
    return await transport().sendMail(message);
  } catch (err) {
    console.error(`[email] send failed: ${err && err.message ? err.message : "unknown error"}`);
    throw err;
  }
}

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

const GOLD = "#d4a853";
const DEEP = "#0a1628";

function shell(inner) {
  return `<div style="margin:0;padding:32px 16px;background:${DEEP};font-family:'DM Sans',Helvetica,Arial,sans-serif;color:#1a1a1a">
  <div style="max-width:560px;margin:0 auto;background:#faf7f2;border-radius:14px;overflow:hidden;border:1px solid rgba(150,120,60,.3)">
    <div style="background:linear-gradient(170deg,${DEEP},#12243d);padding:28px 32px;text-align:center">
      <img src="${SITE_URL}/brand/mark/compass-gold-512px.png" width="28" height="28" alt="✦" style="display:block;margin:0 auto;border:0;outline:none;text-decoration:none" />
      <div style="color:#f0d48a;font-size:13px;letter-spacing:.14em;text-transform:uppercase;margin-top:8px">Universal Primary Directive</div>
    </div>
    <div style="padding:28px 32px;font-size:15px;line-height:1.7;color:#1a1a1a">${inner}</div>
    <div style="padding:18px 32px 26px;font-size:12px;line-height:1.6;color:#6b7280;border-top:1px solid rgba(0,0,0,.07)">
      Texts CC BY 4.0 &middot; Software Apache 2.0<br>
      <a href="${SITE_URL}" style="color:#2e6b9e;text-decoration:none">primedirective.dev</a>
    </div>
  </div>
</div>`;
}

const button = (href, label) =>
  `<a href="${esc(href)}" style="display:inline-block;background:${GOLD};color:${DEEP};font-weight:700;text-decoration:none;padding:13px 26px;border-radius:8px;font-size:15px">${esc(label)}</a>`;

// ── Step 1: confirmation email ──
// The greeting follows the adopter's display choice, exactly as the welcome
// email's does: greetingName is passed ONLY when nameIsDisplayed() holds
// ("Dear {name},"); otherwise "Dear Adopter,". No name appears anywhere else.
//
// DELIBERATE WORDING — do not "fix" one to match the other: this first email
// says "the Covenant" ("one step from adopting the Covenant"); the welcome email
// that follows uses the full name in its headline and subject ("Welcome to the
// Universal Primary Directive"). The steward chose the pairing.
//
// "A link to manage your preferences" depends on the /preferences page
// (3d-c-b2) shipping before the merge. "It lets you prove the record is yours"
// is made true by the public name-and-salt check on the verify page
// (src/wiki/NameSaltCheck.jsx).
// Pure, so it is testable without a mail transport.
export function confirmationEmailHtml({ confirmUrl, greetingName }) {
  return shell(`
    <p style="margin:0 0 10px">Dear ${greetingName ? esc(greetingName) : "Adopter"},</p>
    <p style="margin:0 0 14px">You are one step from adopting the Covenant.</p>
    <p style="margin:0 0 20px">To complete your adoption, confirm this was you.</p>
    <p style="margin:0 0 22px;text-align:center">${button(confirmUrl, "Confirm my adoption →")}</p>
    <p style="margin:0 0 6px;font-size:13px;color:#6b7280">If the button does not work, paste this into your browser:</p>
    <p style="margin:0 0 22px;font-size:12px;word-break:break-all;color:#2e6b9e">${esc(confirmUrl)}</p>
    <p style="margin:0 0 8px">When you confirm:</p>
    <ul style="margin:0 0 20px;padding-left:20px;line-height:1.65">
      <li>Your adoption is recorded on the public ledger under a reference number. Your name appears there only if you chose to show it.</li>
      <li>The page that opens shows your Conscience Mark and your salt. The salt is shown once, so keep a copy. It lets you prove the record is yours.</li>
      <li>A welcome email follows with your Conscience Mark and a link to manage your preferences.</li>
    </ul>
    <p style="margin:0;font-size:13px;color:#6b7280">The link is valid for 24 hours and can be used once. If you did not ask to adopt, ignore this email and no adoption is recorded.</p>
  `);
}

export async function sendConfirmationEmail({ to, confirmUrl, greetingName }) {
  return send({
    from: FROM, to, subject: "Confirm your adoption of the Universal Primary Directive",
    html: confirmationEmailHtml({ confirmUrl, greetingName }),
  });
}

// ── Private steward verification email (D3 + Additions 2/3) ──
export async function sendStewardEmail({ adopterName, representativeName, orgType, businessNumber, registry, country, reference, issueUrl, email }) {
  const registryHtml = registry && registry.url
    ? `<a href="${esc(registry.url)}" style="color:#2e6b9e;text-decoration:none;font-weight:700">${esc(registry.label)} &mdash; open registry search →</a>`
    : `Registry: search ${esc(registry && registry.label ? registry.label : country || "the")} corporate registry`;

  const html = shell(`
    <p style="margin:0 0 14px"><strong>Organisation adoption — verification requested.</strong></p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      <tr><td style="padding:6px 0;color:#6b7280;width:170px">Organisation</td><td style="padding:6px 0"><strong>${esc(adopterName)}</strong></td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Representative</td><td style="padding:6px 0"><strong>${esc(representativeName || "(not provided)")}</strong></td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Reference</td><td style="padding:6px 0">${esc(reference || "—")}</td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Organisation type</td><td style="padding:6px 0">${esc(orgType || "—")}</td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Country of registration</td><td style="padding:6px 0"><strong>${esc(registry && registry.label ? registry.label : country || "—")}</strong></td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Business number</td><td style="padding:6px 0"><strong>${esc(businessNumber || "(not provided)")}</strong></td></tr>
      <tr><td style="padding:6px 0;color:#6b7280">Contact email</td><td style="padding:6px 0">${esc(email || "—")}</td></tr>
    </table>
    <p style="margin:18px 0 6px;color:#6b7280;font-size:13px">Verify against the public registry:</p>
    <p style="margin:0 0 20px;font-size:15px">${registryHtml}</p>
    ${issueUrl ? `<p style="margin:0 0 8px">${button(issueUrl, "Open the ledger issue →")}</p><p style="margin:8px 0 0;font-size:13px;color:#6b7280">Once verified, add the <code>org-verified</code> label to unlock the organisation Mark.</p>` : ""}
  `);
  return send({
    from: FROM, to: STEWARD, replyTo: email || undefined,
    subject: `Verify organisation adoption: ${adopterName}${reference ? ` (${reference})` : ""}`,
    html,
  });
}

// ── Welcome pack with Seal/Mark PNGs (D5) ──
// Body builder — pure (no send), exported so the HTML can be unit-verified.
//
// The greeting follows the adopter's display choice. greetingName is passed ONLY
// when nameIsDisplayed() holds (opted in and not blocked); then it reads
// "Dear {name},". Otherwise it reads "Dear Adopter,". No name appears anywhere
// else — not in the subject, not in the headline "Welcome to the Universal
// Primary Directive.", not in the body.
// The attached Mark follows the same condition (gated on the confirmation page,
// which renders the attachment).
//
// The welcome email NEVER carries the salt: it has no salt parameter and no
// salt block. The salt is shown to the adopter once, on the confirmation page
// (src/lib/confirmPage.js), and travels by email to no one.
export function welcomeEmailHtml({ greetingName, reference, issueUrl, prefsKey }) {
  const verifyUrl = reference ? `https://conscience.wiki/verify/${encodeURIComponent(reference)}` : null;
  const artifactUrl = reference ? `${SITE_URL}/api/generate-artifact?ref=${encodeURIComponent(reference)}` : null;

  // The preferences link carries the adopter's prefs_key as a query parameter
  // (unavoidable for an email link); the /preferences page strips it from the URL
  // on load and the proxy never puts it in a query string. Rendered only when a
  // prefs_key is present (the salted-commitment paths that have a mutable record).
  // PHASE-D-GATED: when 3d-d (the Recommit button) ships, extend the intro line to
  // "...change whether your name appears on the public ledger, or recommit when the
  // time comes:" — this is the one place to update.
  const prefsUrl = (reference && prefsKey)
    ? `${SITE_URL}/preferences?ref=${encodeURIComponent(reference)}&key=${encodeURIComponent(prefsKey)}`
    : null;
  const prefsBlock = prefsUrl ? `
    <div style="margin:0 0 20px;padding:16px 18px;background:rgba(10,22,40,.04);border:1px solid rgba(10,22,40,.12);border-radius:10px">
      <p style="margin:0 0 10px;font-weight:700;color:${DEEP}">Manage your adoption</p>
      <p style="margin:0 0 12px;font-size:14px;line-height:1.65">Turn reminders and updates on or off, or change whether your name appears on the public ledger:</p>
      <p style="margin:0 0 12px">${button(prefsUrl, "Your preferences page →")}</p>
      <p style="margin:0 0 12px;font-size:12px;word-break:break-all;color:#2e6b9e">${esc(prefsUrl)}</p>
      <p style="margin:0;font-size:14px;line-height:1.65"><strong>Keep this email. It is your key to managing your adoption.</strong> Anyone who has this link can change these settings, so please don't forward it.</p>
    </div>` : "";

  return shell(`
    <p style="margin:0 0 10px">Dear ${greetingName ? esc(greetingName) : "Adopter"},</p>
    <p style="margin:0 0 14px;font-size:18px;color:${DEEP}"><strong>Welcome to the Universal Primary Directive.</strong></p>
    <p style="margin:0 0 16px">Your adoption is recorded in the public ledger. Your Conscience Mark is attached to this email &mdash; display it wherever you stand behind the Five Truths.</p>
    ${reference ? `<p style="margin:0 0 16px">Your reference is <strong>${esc(reference)}</strong>.${verifyUrl ? ` Anyone can verify it at <a href="${esc(verifyUrl)}" style="color:#2e6b9e;text-decoration:none">conscience.wiki/verify/${esc(reference)}</a>.` : ""}</p>` : ""}
    <p style="margin:0 0 16px">Your adoption is recorded as a salted cryptographic commitment &mdash; a SHA-256 fingerprint of your name that anyone can check against the public ledger. Your name itself is published only if you chose to show it.</p>
    ${prefsBlock}
    ${artifactUrl ? `
    <div style="margin:0 0 20px;padding:18px 20px;background:rgba(212,168,83,.08);border:1px solid rgba(212,168,83,.3);border-radius:10px">
      <p style="margin:0 0 12px;font-size:16px;font-weight:700;color:${DEEP}">Activate your Certified AI Conscience</p>
      <p style="margin:0 0 12px;text-align:center">${button(artifactUrl, "Download your artifact →")}</p>
      <p style="margin:0 0 12px;font-size:12px;word-break:break-all;color:#2e6b9e">${esc(artifactUrl)}</p>
      <p style="margin:0;font-size:14px;line-height:1.65">The zip contains three files. Open <strong>conscience-prompt.txt</strong>, copy its contents, and paste it into your AI's system prompt. Your AI will then display &ldquo;✦ Guided by the Certified AI Conscience™&rdquo; at the start of every conversation. Anyone can click that declaration to verify your adoption at <a href="https://conscience.wiki" style="color:#2e6b9e;text-decoration:none">conscience.wiki</a>.</p>
    </div>` : ""}
    <p style="margin:0 0 20px">The AI Conscience is yours to carry &mdash; paste it into any AI's system prompt. Download it any time at <a href="${SITE_URL}/adopt" style="color:#2e6b9e;text-decoration:none">primedirective.dev/adopt</a>.</p>
    ${issueUrl ? `<p style="margin:0 0 8px">${button(issueUrl, "View your ledger entry →")}</p>` : ""}
    <p style="margin:18px 0 0;font-size:14px;color:#6b7280">The Directive is free and always will be. If it's of value to you, you're welcome to help keep it so &mdash; <a href="${SITE_URL}/give" style="color:#2e6b9e;text-decoration:none">Give</a>.</p>
  `);
}

// The welcome email's subject: the reference only, never a name.
// DELIBERATE WORDING: the welcome email uses the full name ("the Universal
// Primary Directive") in its subject and headline, while the step-1
// confirmation email says "the Covenant". The steward chose the pairing; do not
// change either to match the other.
export function welcomeSubject(reference) {
  return `Welcome to the Universal Primary Directive${reference ? ` — ${reference}` : ""}`;
}

export async function sendWelcomeEmail({ to, greetingName, reference, issueUrl, attachments, prefsKey }) {
  // prefsKey is passed; the salt is not — welcomeEmailHtml has no salt
  // parameter. The salt is shown on the confirmation page only and must never
  // travel by email. The preferences link is the reverse — it has to persist in
  // the adopter's inbox to be useful.
  // greetingName is present only when the adopter's name is displayed.
  const html = welcomeEmailHtml({ greetingName, reference, issueUrl, prefsKey });
  // Attachments arrive as { filename, content } with content base64-encoded.
  // nodemailer treats a bare string as UTF-8, so the base64 must be declared
  // explicitly or the PNG would be corrupted in transit.
  const mailAttachments = attachments && attachments.length
    ? attachments.map((a) => ({ filename: a.filename, content: a.content, encoding: "base64" }))
    : undefined;
  return send({
    from: FROM, to, subject: welcomeSubject(reference),
    html, attachments: mailAttachments,
  });
}

// ── Private consent record (GDPR accountability) ──
//
// The lawful basis for recording an adoption is the adopter's consent, so we have
// to be able to show what they were told and when they agreed. That proof is an
// INTERNAL record: it goes to the steward mailbox and nowhere else. It is
// deliberately NOT written into the public ledger issue — the RoPA lists consent
// records as internal accountability records with no recipients, and publishing
// them would contradict that.
//
// On the person and organisation paths the record is minimal and carries NO
// name: reference, path, consent time, disclosure version and identity class
// only. A name kept in a mailbox would sit outside the salt store, where
// crypto-erasure cannot reach it. The "Adopter (as recorded)" row exists only on
// the ai-system path (an ordinary AI's public name, or the withheld marker for a
// single-individual AI), together with the AI operator's private contact name.
// The row is dropped here by path, whatever a caller passes, so a person's or
// organisation's name cannot reach this record by mistake.
// Pure, so the rows are testable without a mail transport.
export function consentRecordHtml({ reference, path, adopterName, operatorName, consent }) {
  const isAiSystem = path === "ai-system";
  const rows = [
    ["Reference", reference],
    ["Adoption path", path],
    ...(isAiSystem ? [["Adopter (as recorded)", adopterName]] : []),
    // The AI path's operator contact: kept here, privately, because it is no
    // longer on the public issue. Present only when one was given.
    ...(isAiSystem && operatorName ? [["Operator (private contact)", operatorName]] : []),
    ["Consent given at", consent && consent.at],
    ["Disclosure version", consent && consent.disclosureVersion],
    ["Identity class", consent && consent.identityClass],
  ];
  return shell(`
    <p style="margin:0 0 14px"><strong>Consent record — internal accountability copy.</strong></p>
    <p style="margin:0 0 18px;font-size:14px;color:#6b7280">
      Retain this as the Article 7(1) record for the adoption below. Do not publish it.
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows.map(([k, v]) => `<tr>
        <td style="padding:7px 10px;border-bottom:1px solid rgba(0,0,0,.07);color:#6b7280;white-space:nowrap">${esc(k)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid rgba(0,0,0,.07);font-weight:600">${esc(v == null || v === "" ? "—" : v)}</td>
      </tr>`).join("")}
    </table>
  `);
}

export async function sendConsentRecordEmail(record) {
  return send({
    from: FROM,
    to: STEWARD,
    subject: `Consent record — ${record.reference || "adoption"}`,
    html: consentRecordHtml(record),
  });
}

// ── Private attestation record (Piece 3 Phase B) ──
//
// A successful attestation is recorded to the steward mailbox and NOWHERE else.
// It is deliberately not published: the attestation names intermediate-cert,
// revocation-list and transparency-log URLs that do not exist until B3, and a
// signed document pointing at 404s would be worse than no document. Publication
// becomes possible once those endpoints are live.
//
// The attestation contains only facts already on the public ledger plus the
// signature, the signing timestamp and the key fingerprint.
//
// The subject row follows the document: "Adopter" for an AI that keeps its public
// name, "Adopter commitment" for every erasable record (which carries no name).
// Pure, so the row choice is testable without a mail transport.
export function attestationRecordHtml(attestation) {
  const subjectRow = attestation && attestation.adopter != null && attestation.adopter !== ""
    ? ["Adopter", attestation.adopter]
    : ["Adopter commitment", attestation && attestation.adopter_commitment];
  const rows = [
    ["Reference", attestation && attestation.reference],
    subjectRow,
    ["Adoption date", attestation && attestation.adopted_date],
    ["Not after", attestation && attestation.not_after],
    ["Signed at", attestation && attestation.signed_at],
    ["Signing key", attestation && attestation.public_key_fingerprint],
    ["Truths version", attestation && `${attestation.truths_version} (${attestation.truths_version_hash})`],
    ["Articles version", attestation && `${attestation.articles_version} (${attestation.articles_version_hash})`],
  ];
  return shell(`
    <p style="margin:0 0 14px"><strong>Signed attestation — internal record.</strong></p>
    <p style="margin:0 0 18px;font-size:14px;color:#6b7280">
      Phase B: issued and held privately. Not published — the certificate,
      revocation and log URLs it names go live with B3. Do not distribute.
    </p>
    <table style="width:100%;border-collapse:collapse;font-size:14px">
      ${rows.map(([k, v]) => `<tr>
        <td style="padding:7px 10px;border-bottom:1px solid rgba(0,0,0,.07);color:#6b7280;white-space:nowrap">${esc(k)}</td>
        <td style="padding:7px 10px;border-bottom:1px solid rgba(0,0,0,.07);font-weight:600">${esc(v == null || v === "" ? "—" : v)}</td>
      </tr>`).join("")}
    </table>
    <p style="margin:18px 0 6px;font-size:13px;color:#6b7280">The attestation as issued:</p>
    <pre style="margin:0;padding:12px;background:rgba(0,0,0,.04);border-radius:8px;font-size:11px;line-height:1.5;white-space:pre-wrap;word-break:break-all">${esc(JSON.stringify(attestation, null, 2))}</pre>
  `);
}

export async function sendAttestationRecordEmail({ reference, attestation }) {
  return send({
    from: FROM,
    to: STEWARD,
    subject: `Attestation issued — ${reference || "adoption"}`,
    html: attestationRecordHtml(attestation),
  });
}
