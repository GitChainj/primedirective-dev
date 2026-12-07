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
