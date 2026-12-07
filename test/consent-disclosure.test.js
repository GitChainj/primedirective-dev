// The consent disclosure must be ONE set of words.
//
// api/adopt.js will not create an adoption without consent.disclosureVersion,
// and a machine asserting consent to text it cannot read would make that consent
// a formality. So the words a human is shown and the words published for a
// machine have to be the same words — these tests fail if they ever diverge,
// and if a superseded version is ever edited.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import {
  DISCLOSURE,
  DISCLOSURE_VERSION,
  DISCLOSURE_URL,
  disclosureText,
  disclosureArtifact,
  affirmationFor,
} from "../src/consent/disclosure.js";

const REPO = path.resolve(import.meta.dirname, "..");
const WELL_KNOWN = path.join(REPO, "public", ".well-known");
const publishedPath = path.join(WELL_KNOWN, `${DISCLOSURE_VERSION}.json`);

test("the published artefact matches the canonical source exactly", () => {
  assert.ok(
    fs.existsSync(publishedPath),
    `${DISCLOSURE_VERSION}.json is missing — run: npm run build:consent`,
  );
  const published = JSON.parse(fs.readFileSync(publishedPath, "utf8"));
  assert.deepStrictEqual(
    published,
    disclosureArtifact(),
    "the published disclosure has drifted from src/consent/disclosure.js — run: npm run build:consent",
  );
});

test("the artefact is served at the URL the source names", () => {
  assert.strictEqual(DISCLOSURE_URL, `/.well-known/${DISCLOSURE_VERSION}.json`);
  // The path the URL implies is the path the file actually occupies.
  assert.ok(fs.existsSync(path.join(REPO, "public", DISCLOSURE_URL.replace(/^\//, ""))));
});

test("the current version carries the clarified permanence wording, not the signed claim", () => {
  const text = disclosureText();
  // 1.3 (A2): what is permanent is the anonymous commitment, not the identity.
  assert.match(text, /What is permanent is this anonymous commitment, not your identity/);
  assert.match(text, /a signature, once made, cannot be un-signed/);
  // The material disclosure carried over from 1.2: public copies escape recall.
  assert.match(text, /Because the ledger is public, copies may be held by others and we cannot recall them/);
  assert.ok(
    !/cryptographically signed/.test(text),
    "an adoption record is hashed, not signed — signatures belong to Foundation attestations",
  );
});

test("the disclosure still names every fact the ledger actually records", () => {
  const text = disclosureText();
  // 1.3: names are off the ledger — a salted commitment stands in — and the
  // adoption now carries a 12-month term.
  for (const fact of ["commitment", "date", "reference number", "version of the covenant", "salted hash", "12 months"]) {
    assert.ok(text.includes(fact), `the disclosure must name: ${fact}`);
  }
  // 1.3: durability is the anonymous commitment's, not the identity's.
  assert.match(text, /permanent and independently verifiable/);
  // 1.2's pseudonymity disclosure, retained and corrected in 1.4: the name
  // given — real or chosen — is held privately, and shown publicly only if the
  // adopter ticks the display box.
  assert.match(text, /real name or one you choose/);
  assert.match(text, /publish your name unless you choose to show it/);
  assert.match(text, /privacy@primedirective\.dev/);
  assert.match(text, /what erasure means here/);
});

test("1.4: every path's published record is listed, a person publishes nothing else, and the 1.3 claim is gone", () => {
  const text = disclosureText();
  assert.match(text, /whether you adopted as a person, an organisation or an AI system/);
  assert.ok(text.includes(
    "for an organisation, also: its type, country of registration, website and size; its representative's role; " +
    "whether it deploys AI systems, how many, and any systems it names; for a registered organisation, whether it " +
    "has declared the Platform Rule; and any affirmation it writes. The organisation's name, its business number, " +
    "and its representative's name and email are not published;"));
  assert.ok(text.includes(
    "for an AI system, also: its name and public key (did:key), its platform, whether it adopts in its own name " +
    "or through an operator, its statement of conscience, and any affirmation. An AI system that serves a single " +
    "individual publishes a commitment to its name instead of the name. The operator's name and email are not published."));
  assert.ok(text.includes("If you adopt as a person or a Founding Venture, nothing else you give us is published."));
  assert.ok(text.includes("It is shown publicly, beside your adoption and on your Conscience Mark, only if you tick the box to show it, and you can withdraw it at any time. The Foundation may decline to display a name."));
  assert.ok(!/nothing you choose is shown on the public ledger/.test(text), "1.3's claim is gone");
  assert.ok(!/it is never displayed/.test(text));
  // The three approved qualifiers: an organisation's published details stay.
  assert.ok(text.includes("For a person, the ledger then keeps only an anonymous record marked as no longer in force; an organisation's or AI system's published details stay on its record, marked as no longer in force."));
  assert.ok(DISCLOSURE.consentStatement.endsWith("only an anonymous record remains, together with any details an organisation chose to publish."));
});

test("1.4: the name-display box carries exactly the approved label and the sentence beneath it", () => {
  assert.strictEqual(DISCLOSURE.optIns.display.label,
    "Show my name publicly beside my adoption and on my Conscience Mark.");
  assert.strictEqual(DISCLOSURE.optIns.display.consent,
    "I understand this shows publicly that I have adopted the UPD, that I can withdraw my name at any time, and that copies made by others may persist after I do.");
});

test("the disclosure states the renewable 12-month lifecycle and its four end states", () => {
  const text = disclosureText();
  assert.match(text, /in force for 12 months, then lapses unless you recommit/);
  assert.match(text, /Recommitting within four weeks of the term's end keeps your original adoption date/);
  assert.match(text, /you may renew it at the end of each term/);
  // Withdrawal by the adopter and revocation by the Foundation, and what is left.
  assert.match(text, /the Foundation may revoke an adoption/);
  assert.match(text, /only an anonymous record remains/);
  assert.match(text, /marked as no longer in force/);
});

test("the affirmation is path-aware: an AI makes the declaration (A5), everyone else affirms consent (A4)", () => {
  assert.strictEqual(affirmationFor("ai-system"), DISCLOSURE.aiAffirmation);
  assert.notStrictEqual(affirmationFor("ai-system"), DISCLOSURE.consentStatement);
  for (const p of ["person", "organisation", undefined]) {
    assert.strictEqual(affirmationFor(p), DISCLOSURE.consentStatement, `path ${p} must affirm consent (A4)`);
    assert.notStrictEqual(affirmationFor(p), DISCLOSURE.aiAffirmation);
  }
  // A5 is a declaration, never consent — the word is deliberately absent.
  assert.ok(!/I explicitly consent/.test(DISCLOSURE.aiAffirmation));
  assert.match(DISCLOSURE.aiAffirmation, /in its own name, as a declaration/);
  // An AI publishes its name and key, so its ended record is NOT anonymised —
  // the affirmation says the record stays, rather than claiming anonymity.
  assert.match(DISCLOSURE.aiAffirmation, /the record stays on the public ledger, marked as no longer in force/);
  assert.ok(!/only an anonymous record remains/.test(DISCLOSURE.aiAffirmation));
});

test("the three opt-in box texts are versioned in the artifact, and the reminder is opt-in", () => {
  const art = disclosureArtifact();
  assert.ok(art.opt_ins && art.opt_ins.reminder && art.opt_ins.updates && art.opt_ins.display,
    "opt_ins must be published in the artifact");
  assert.match(DISCLOSURE.optIns.reminder.label, /reminder before my adoption lapses/);
  assert.match(DISCLOSURE.optIns.updates.label, /stewardship updates from the Foundation/);
  assert.match(DISCLOSURE.optIns.display.label, /Show my name publicly beside my adoption and on my Conscience Mark/);
  // A3 now makes the reminder conditional on asking, matching the opt-in box.
  assert.match(disclosureText(), /If you ask us to, we will remind you before it lapses/);
  assert.ok(!/\bWe will remind you before it lapses/.test(disclosureText()), "the unconditional promise is gone");
});

test("the component selects via affirmationFor and the AI form wires the path", () => {
  const consent = fs.readFileSync(path.join(REPO, "src", "AdoptConsent.jsx"), "utf8");
  assert.match(consent, /affirmationFor\(path\)/, "AdoptConsent must select the affirmation via affirmationFor(path)");
  const adopt = fs.readFileSync(path.join(REPO, "src", "Adopt.jsx"), "utf8");
  // Without this prop the AI form falls to the A4 default and silently shows an
  // AI adopter the human consent statement.
  assert.match(adopt, /<AdoptConsent[^>]*path="ai-system"/, 'the AI form must pass path="ai-system" to AdoptConsent');
});

test("the human rendering and the machine rendering come from one source", () => {
  // Every word in the machine text must originate in the structure the
  // component renders — no string in this test, and none in the component,
  // is an independent copy of the wording.
  const fromStructure = [
    DISCLOSURE.heading,
    DISCLOSURE.recordsIntro,
    ...DISCLOSURE.records.flat().map((p) => p.t ?? p.b ?? p.a),
    ...DISCLOSURE.paragraphs.flat().map((p) => p.t ?? p.b ?? p.a),
    DISCLOSURE.consentStatement,
    DISCLOSURE.aiAffirmation,
    ...Object.values(DISCLOSURE.optIns).flatMap((o) => [o.label, o.consent]),
  ].filter(Boolean);
  const text = disclosureText();
  for (const fragment of fromStructure) {
    assert.ok(
      text.includes(fragment),
      `a fragment of the canonical structure is missing from the published text: ${fragment.slice(0, 40)}…`,
    );
  }
});

test("superseded versions stay published, frozen, and marked", () => {
  const superseded = fs
    .readdirSync(WELL_KNOWN)
    .filter((f) => /^consent-disclosure-.*\.json$/.test(f) && f !== `${DISCLOSURE_VERSION}.json`);

  assert.ok(superseded.length > 0, "at least one superseded version should remain published");

  for (const file of superseded) {
    const doc = JSON.parse(fs.readFileSync(path.join(WELL_KNOWN, file), "utf8"));
    assert.strictEqual(doc.status, "superseded", `${file} must be marked superseded`);
    assert.ok(doc.superseded_by, `${file} must name its successor`);
    assert.ok(doc.text && doc.text.length > 0, `${file} must retain its text`);
    assert.notStrictEqual(doc.version, DISCLOSURE_VERSION);
  }
});

test("version 1.0's exact wording is preserved, including the error it was retired for", () => {
  // Deliberately asserts the OLD, wrong sentence is still there. A consent
  // record referencing 1.0 must remain readable against the words it was
  // actually given — correcting history would destroy the accountability
  // record rather than improve it.
  const doc = JSON.parse(fs.readFileSync(path.join(WELL_KNOWN, "consent-disclosure-1.0.json"), "utf8"));
  assert.strictEqual(doc.version, "consent-disclosure-1.0");
  assert.match(
    doc.text,
    /Because the record is cryptographically signed, copies may be held by others/,
    "1.0 must keep its original wording verbatim, mistake included",
  );
  assert.match(doc.note, /recomputable hash and no signature/);
});

test("the version is bumped rather than edited in place", () => {
  assert.strictEqual(DISCLOSURE_VERSION, "consent-disclosure-1.4");
  // adopt.js only presence-checks disclosureVersion, so a bump cannot reject
  // an otherwise valid adoption. This asserts the shape that check relies on.
  assert.ok(typeof DISCLOSURE_VERSION === "string" && DISCLOSURE_VERSION.length > 0);
});

test("ai-covenant.json points at the current disclosure, never a superseded one", () => {
  // ai-covenant.json lagged at consent-disclosure-1.1 through the 1.1→1.2 and
  // 1.2→1.3 bumps. This pin fails if it is ever left behind a third time.
  const covenant = JSON.parse(fs.readFileSync(path.join(WELL_KNOWN, "ai-covenant.json"), "utf8"));
  const text = JSON.stringify(covenant);
  assert.ok(text.includes(`${DISCLOSURE_VERSION}.json`), `ai-covenant.json must reference ${DISCLOSURE_VERSION}`);
  // Self-maintaining: every consent-disclosure reference must equal the live
  // version — no hardcoded range to rot once 1.3 is itself superseded, and no
  // assumption about where in the document the reference sits.
  const refs = text.match(/consent-disclosure-\d+\.\d+/g) ?? [];
  assert.ok(refs.length > 0, "ai-covenant.json must reference the consent disclosure");
  for (const ref of refs) {
    assert.equal(ref, DISCLOSURE_VERSION,
      `ai-covenant.json still references ${ref}; expected ${DISCLOSURE_VERSION}`);
  }
});
