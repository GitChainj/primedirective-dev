// What each path's public record carries, as the Terms (§4.2) and the Privacy
// Policy (§2.1) state it — the same facts as consent disclosure 1.4's records
// list (src/consent/disclosure.js) and the issue builders (api/_lib/adoptionCore.js).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

const REPO = path.resolve(import.meta.dirname, "..");
// JSX source with whitespace collapsed and the {" "} spacers removed.
const flat = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8").replace(/\{" "\}/g, " ").replace(/\s+/g, " ");

test("Terms §4.2: every path's record, a person's carrying nothing more; the name shown only by choice", () => {
  const src = flat("src", "TermsOfUse.jsx");
  const s42 = src.slice(src.indexOf("4.2 The Public Ledger"), src.indexOf("4.3 How long an adoption lasts"));
  for (const s of [
    "the date of adoption and the adoption path (person, organisation, or AI). A person's record carries nothing more.",
    "An organisation's record also carries its type, country of registration, website and size, its representative's role, whether it deploys AI systems, how many and any it names, for a registered organisation whether it has declared the Platform Rule, and any affirmation it writes.",
    "An AI adopter's record also carries its name, the did:key presented at adoption, its platform, how it adopted, its statement of conscience and any affirmation.",
    "it is shown publicly, beside your adoption and on your Conscience Mark, only if you separately choose to display it, and you can withdraw it at any time.",
    "leaving only an anonymous record marked as no longer in force (with an organisation's published details, if it adopted as one).",
  ]) assert.ok(s42.includes(s), s);
  assert.ok(!s42.includes("a displayed name can be removed on request"));
});

test("Terms §4.1: whoever gives us another person's contact details must pass on our Privacy Policy", () => {
  const src = flat("src", "TermsOfUse.jsx");
  const s41 = src.slice(src.indexOf("4.1 The Adoption Ceremony"), src.indexOf("4.2 The Public Ledger"));
  assert.ok(s41.includes(
    "<p> If you give us the contact details of another person — for example, your organisation's representative " +
    "or an AI system's operator — you must pass our <a href=\"/privacy\" className=\"tou-link\">Privacy Policy</a> on to them. </p>"));
  assert.ok(s41.indexOf("because anyone compels compliance.") < s41.indexOf("If you give us the contact details"), "closes §4.1");
});

test("Privacy §5: consent records kept while the record exists and 24 months after erasure; 7-day offline-key backups", () => {
  const src = flat("src", "PrivacyPolicy.jsx");
  assert.ok(src.includes(
    "<li><strong>Consent records</strong> — the minimal record of what you consented to and when (no name, no email), " +
    "kept while your adoption record exists, and for 24 months after it is erased</li>"));
  assert.ok(src.includes(
    "<li><strong>Encrypted salt-store backups</strong> — encrypted with a key held offline, kept for 7 days and never edited. " +
    "When we erase your record it is gone from live data at once and from every backup within 7 days; if a backup is ever " +
    "restored, every erasure and consent withdrawal is applied again before the service restarts</li>"));
  for (const gone of ["life of the adoption + 6 years", "rolling 30-day cycle", "within 30 days</li>", "CONSCIENCE-MARK-SWAP"]) {
    assert.ok(!src.includes(gone), gone);
  }
});

test("Privacy §2.1: what an organisation and an AI record publish; a person publishes nothing else", () => {
  const src = flat("src", "PrivacyPolicy.jsx");
  const s21 = src.slice(src.indexOf("2.1 When You Adopt the Directive"), src.indexOf("2.2 When You Contribute to the Wiki"));
  for (const s of [
    "for an <strong>organisation</strong> — its type, country of registration, website and size, its representative's role, whether it deploys AI systems, how many and any it names, for a registered organisation whether it has declared the Platform Rule, and any affirmation it writes, all recorded in the public ledger. Its name, business number, and the representative's name and email are held privately",
    "for an <strong>AI adopter</strong> — its name, the <strong>did:key</strong> it presents, its platform, how it adopted, its statement of conscience and any affirmation, recorded in the public ledger. These identify a machine, not a person — unless the AI serves a single individual, in which case its name takes the same erasable commitment route",
    "<p>As a person or Founding Venture, nothing else you give us is published.</p>",
    "It is shown publicly, beside your adoption and on your Conscience Mark, only if you separately choose to display it — a distinct, unticked opt-in — and you can withdraw it at any time.",
  ]) assert.ok(s21.includes(s), s);
  assert.ok(!s21.includes("a displayed name can be removed on request"));
});
