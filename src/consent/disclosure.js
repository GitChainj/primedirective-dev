// src/consent/disclosure.js — THE canonical consent disclosure.
//
// One definition, two renderings. The human adopt form renders it as JSX with
// emphasis and links; the machine artefact under public/.well-known/ renders it
// as plain text. Neither holds its own copy of the words, so neither can drift
// from the other.
//
// ── Why a machine needs this at all ──
// api/adopt.js requires consent.disclosureVersion before it will create an
// adoption. A Cloud-AI can assert a version string trivially, but asserting
// consent to text it cannot read would make the consent a formality. The
// disclosure is therefore published as a fetchable artefact keyed to its
// version, so an adopting AI can retrieve exactly what it is agreeing to,
// byte-for-byte, before it agrees.
//
// ── Versioning ──
// Every consent record stores the version it was shown (GDPR Article 7(1)
// accountability: we must be able to say which words a given adopter agreed to).
// So a version is never edited in place. Bump it, and keep the superseded text
// published at its own URL for as long as any consent record references it.
//
//   1.0 → superseded 2026-10. Said the ledger record is "cryptographically
//         signed", which was false: adoption records carry a recomputable hash
//         and no signature. Preserved verbatim at
//         public/.well-known/consent-disclosure-1.0.json.
//   1.1 → superseded 2026-10. Described the recorded facts as including "the
//         name or pseudonym you give us" — true before the salted-commitment
//         migration, when names were published on the ledger. Preserved
//         verbatim at public/.well-known/consent-disclosure-1.1.json.
//   1.2 → superseded 2026-11. Called the public record "permanent and public"
//         without qualification. 1.3 clarifies that what is permanent is the
//         anonymous commitment, not the adopter's identity, and that an adoption
//         runs for a renewable 12-month term with a four-state lifecycle.
//         Preserved verbatim at public/.well-known/consent-disclosure-1.2.json.
//   1.3 → superseded 2026-12. The commitment — not the identity — is what is
//         durable; the adoption is in force for 12 months and then lapses
//         unless recommitted (states: in force / lapsed / withdrawn / revoked).
//         A human adopter affirms consent (A4); an AI adopter makes a
//         declaration in its own name (aiAffirmation, A5), because a system
//         cannot give Article 9 consent. Superseded because it said "nothing
//         you choose is shown on the public ledger" although a name can be
//         shown by opt-in, and it did not list what an organisation's or AI
//         system's record publishes. Preserved verbatim at
//         public/.well-known/consent-disclosure-1.3.json.
//   1.4 → current. The records list names what an organisation's and an AI
//         system's record also publish; a person or Founding Venture publishes
//         nothing else; the name-display box says where a shown name appears
//         and what showing it means; an organisation's published details stay
//         on its record when its adoption ends.
//
// ── Segment format ──
// Each paragraph is an array of parts so both renderings come from one source:
//   { t: "plain text" }
//   { b: "bold text" }
//   { a: "link text", href: "/where" }
// Plain-text rendering concatenates the words and appends a link's href in
// parentheses, so a machine reading the artefact still learns where to look.

export const DISCLOSURE_VERSION = "consent-disclosure-1.4";

// The URL the published artefact for the CURRENT version lives at. Named here
// so the contract, the component and the generator cannot disagree about it.
export const DISCLOSURE_URL = `/.well-known/${DISCLOSURE_VERSION}.json`;

export const DISCLOSURE = {
  version: DISCLOSURE_VERSION,
  heading: "Before you adopt — what this records",
  recordsIntro: "Your adoption creates a public record containing:",
  records: [
    [{ t: "a public " }, { b: "reference number" }, { t: " (for example UPD-2026-0001);" }],
    [{ t: "the " }, { b: "date" }, { t: " of adoption;" }],
    [{ t: "whether you adopted as a " }, { b: "person, an organisation or an AI system" }, { t: ";" }],
    [{ t: "the " }, { b: "version of the covenant" }, { t: " you adopted;" }],
    [
      { t: "a " },
      { b: "cryptographic commitment to your name" },
      { t: " — a salted hash that lets anyone verify a name against the record without the name ever being published;" },
    ],
    [
      { t: "the " },
      { b: "term" },
      { t: " of your adoption — it is in force for 12 months, and you may renew it at the end of each term;" },
    ],
    // 1.4: what an organisation's and an AI system's record also publish, so
    // the list is complete for every path (adoptionCore.js buildOrgBody and
    // buildAIBody). A person or Founding Venture publishes nothing more.
    [
      { t: "for an " },
      { b: "organisation" },
      { t: ", also: its type, country of registration, website and size; its representative's role; whether it deploys AI systems, how many, and any systems it names; for a registered organisation, whether it has declared the Platform Rule; and any affirmation it writes. The organisation's name, its business number, and its representative's name and email are not published;" },
    ],
    [
      { t: "for an " },
      { b: "AI system" },
      { t: ", also: its name and public key (did:key), its platform, whether it adopts in its own name or through an operator, its statement of conscience, and any affirmation. An AI system that serves a single individual publishes a commitment to its name instead of the name. The operator's name and email are not published." },
    ],
  ],
  paragraphs: [
    // Names are off the ledger. The public record carries a commitment to the
    // name, not the name; the name is held privately and is erasable. An AI
    // system is the exception — its name and public key do appear.
    [
      { t: "We do " },
      { b: "not" },
      { t: " publish your name unless you choose to show it: we hold it privately and encrypted, and " },
      { b: "erase it on request" },
      { t: " by destroying the key that ties the commitment to it. If an " },
      { b: "AI system" },
      { t: " adopts, its name and public key do appear on the public record." },
    ],
    // A2 (1.3): replaces 1.2's unqualified "permanent and public" paragraph —
    // what is permanent is the anonymous commitment, not the adopter's identity.
    [
      { t: "Your adoption is recorded on a public ledger. The anonymous cryptographic commitment that represents it — and any attestation signed while your adoption is in force — is permanent and independently verifiable: a signature, once made, cannot be un-signed. " },
      { b: "What is permanent is this anonymous commitment, not your identity." },
    ],
    // Carried from 1.2: the public ledger means copies escape our reach — kept
    // as its own paragraph so the material disclosure survives the A2 rewrite.
    [
      { t: "Because the ledger is public, copies may be held by others and we cannot recall them — so please read " },
      { a: "what erasure means here", href: "/privacy" },
      { t: " before you continue." },
    ],
    // A3 (1.3): the renewable 12-month lifecycle, and what happens when it ends.
    [
      { t: "Your adoption is in force for 12 months, then lapses unless you recommit. If you ask us to, we will remind you before it lapses. Recommitting within four weeks of the term's end keeps your original adoption date and unbroken standing; after that, it is a fresh adoption. You may withdraw at any time, and the Foundation may revoke an adoption for the reasons in our Terms — we will tell you why, and you may respond. When an adoption ends, we delete the information linking the record to you, including any displayed name. For a person, the ledger then keeps only an anonymous record marked as no longer in force; an organisation's or AI system's published details stay on its record, marked as no longer in force." },
    ],
    // 1.4: replaces 1.3's "nothing you choose is shown on the public ledger",
    // which a name shown by opt-in made untrue.
    [
      { b: "If you adopt as a person or a Founding Venture, nothing else you give us is published." },
      {
        t: " The name you give — your real name or one you choose — is what the commitment is " +
           "made to and what we hold privately. It is shown publicly, beside your adoption and on " +
           "your Conscience Mark, only if you tick the box to show it, and you can withdraw it at " +
           "any time. The Foundation may decline to display a name. An organisation's or AI " +
           "system's record also carries the details listed above.",
      },
    ],
    [
      { t: "Full detail is in our " },
      { a: "Privacy Notice", href: "/privacy" },
      { t: ". For access, correction, erasure, or to withdraw consent: " },
      { a: "privacy@primedirective.dev", href: "mailto:privacy@primedirective.dev" },
      { t: "." },
    ],
  ],
  // A4 — human adopters: affirmative consent (GDPR Art 6(1)(a) + 9(2)(a)).
  consentStatement:
    "I explicitly consent to the Foundation recording my adoption, which may reveal my " +
    "philosophical beliefs. I understand it is in force for 12 months, lapses if not renewed, " +
    "and may be withdrawn by me or revoked by the Foundation for cause, and that when it ends " +
    "only an anonymous record remains, together with any details an organisation chose to publish.",
  // A5 — AI adopters: a declaration in the system's own name, NOT consent. A
  // system cannot give Article 9 consent, which is why this is named
  // aiAffirmation rather than a second consent statement.
  aiAffirmation:
    "This adoption is made by the system in its own name, as a declaration. It is in force " +
    "for 12 months, lapses if not renewed, and may be withdrawn by the operator or revoked by " +
    "the Foundation for cause under our Terms; when it ends, the record stays on the public ledger, marked as no longer in force. " +
    "(Where the system serves a single individual, that person's data is handled under the " +
    "separate salted-commitment consent and erasure terms, not this declaration.)",
  // The three optional opt-in boxes on the human adoption forms. Versioned here
  // so the exact words an adopter was shown are in the published artifact. These
  // are NOT affirmations: each is unticked by default and adoption works without
  // them. (The Witness Network toggle is a disabled preview, not an opt-in, and
  // deliberately does not appear here.)
  optIns: {
    reminder: {
      label: "Email me a reminder before my adoption lapses.",
      consent:
        "We keep your email with your private record and use it only to remind you before " +
        "your 12-month term ends. You can turn this on or off at any time from the preferences " +
        "link in your welcome email; your email is erased when both email options are off, or " +
        "when your adoption ends.",
    },
    updates: {
      label: "Email me stewardship updates from the Foundation.",
      consent:
        "Occasional updates about the Directive. No marketing. Every message carries an " +
        "unsubscribe link, and you can turn this on or off at any time from the preferences " +
        "link in your welcome email; your email is erased when both email options are off, or " +
        "when your adoption ends.",
    },
    // 1.4: the label and the sentence beneath it, shown together wherever
    // display is switched on (/adopt and /preferences).
    display: {
      label: "Show my name publicly beside my adoption and on my Conscience Mark.",
      consent:
        "I understand this shows publicly that I have adopted the UPD, that I can withdraw my " +
        "name at any time, and that copies made by others may persist after I do.",
    },
  },
};

// The affirmation shown at the point of adoption, selected by path: an AI makes
// the declaration in its own name (A5); a person or organisation affirms consent
// (A4). Single source for the selection so the component cannot drift from the
// test, and a wrong path literal surfaces as a failing assertion rather than a
// human consent statement silently shown to an AI.
export function affirmationFor(path, d = DISCLOSURE) {
  return path === "ai-system" ? d.aiAffirmation : d.consentStatement;
}

// Flatten one segmented paragraph to plain text. A link becomes "text (href)"
// so the destination survives into the machine rendering.
function partsToText(parts) {
  return parts
    .map((p) => {
      if (p.t !== undefined) return p.t;
      if (p.b !== undefined) return p.b;
      if (p.a !== undefined) return `${p.a} (${p.href})`;
      return "";
    })
    .join("");
}

// The plain-text rendering published for machines. Deterministic: the generator
// and the drift test both call this, so the artefact is exactly this output.
// Both affirmations appear — the human consent (A4) and the AI declaration (A5)
// — so a reading AI sees the exact words of the declaration it will make.
export function disclosureText(d = DISCLOSURE) {
  const lines = [
    d.heading,
    "",
    d.recordsIntro,
    ...d.records.map((parts) => `- ${partsToText(parts)}`),
    "",
    ...d.paragraphs.flatMap((parts) => [partsToText(parts), ""]),
    // Each affirmation is labelled so a machine reading the blob cannot mistake
    // the human consent statement for its own declaration — the whole point of
    // the A4/A5 split.
    "Affirmation — human adopters:",
    d.consentStatement,
    "",
    "Affirmation — AI adopters:",
    d.aiAffirmation,
    "",
    "Optional at adoption (unticked by default):",
    ...Object.values(d.optIns).flatMap((o) => [`- ${o.label}`, `  ${o.consent}`]),
  ];
  return lines.join("\n");
}

// The exact object published at DISCLOSURE_URL.
export function disclosureArtifact(d = DISCLOSURE) {
  return {
    version: d.version,
    text: disclosureText(d),
    consent_statement: d.consentStatement,
    ai_affirmation: d.aiAffirmation,
    opt_ins: d.optIns,
    status: "current",
    note:
      "This is the disclosure an adopter is shown before adopting. Reference this " +
      "version string as consent.disclosureVersion when POSTing to /api/adopt. " +
      "Human adopters affirm consent_statement; an AI adopter makes the ai_affirmation " +
      "declaration in its own name. Superseded versions stay published at their own URLs " +
      "so a past consent record can still be read against the words it was given.",
  };
}
