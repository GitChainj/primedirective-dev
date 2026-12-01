// The AI path's operator (stewardName) is a person's contact detail. Privacy
// §2.9: "Any human steward contact is held privately and never published." The
// public ledger issue body must never carry the operator's name — on the steward
// path, on the independent path, or for an AI serving a single individual (whose
// operator is often the very person the commitment route protects). The name and
// email are sealed instead as the adoption's contact at the signing service, and
// never put in the consent record or any other mailbox
// (test/adoption-contact.test.js).

import test from "node:test";
import assert from "node:assert";
import { buildSections, aiConsentRecordName, AI_NAME_WITHHELD } from "../api/_lib/adoptionCore.js";
import { consentRecordHtml } from "../api/_lib/email.js";

const OPERATOR = "Operator Person Zxq";
const OPERATOR_EMAIL = "operator.zxq@example.org";
const BASE = {
  aiName: "Test Operator AI",
  platform: "Test Platform",
  adopterDid: "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ",
  briefStatement: "A statement.",
  stewardName: OPERATOR,
  stewardEmail: OPERATOR_EMAIL,
};

function body(d) {
  return buildSections("ai-system", d).join("\n");
}

for (const [label, d] of [
  ["[steward path]", { ...BASE, submissionType: "steward" }],
  ["[independent path, operator named]", { ...BASE, submissionType: "independent" }],
  ["[single-individual AI, steward path]", { ...BASE, submissionType: "steward", servesSingleIndividual: true }],
  ["[single-individual AI, independent path]", { ...BASE, submissionType: "independent", servesSingleIndividual: true }],
]) {
  test(`${label} the public AI issue body never contains the operator's name or email`, () => {
    const text = body(d);
    assert.ok(!text.includes(OPERATOR), "operator name must not be published");
    assert.ok(!text.toLowerCase().includes("zxq"), "no fragment of the operator's name or email");
    assert.ok(!text.includes(OPERATOR_EMAIL));
    // The fact of a contact is still stated, never its content.
    assert.match(text, /\*\*Name:\*\* Provided — held privately\./);
  });
}

test("[no operator given] the body says not provided, and still names nobody", () => {
  const text = body({ ...BASE, submissionType: "independent", stewardName: "", stewardEmail: "" });
  assert.match(text, /\*\*Name:\*\* _\(not provided\)_/);
});

test("[private consent record, operator given] the operator never reaches the mailbox, even if a caller passes one", () => {
  // The operator's contact is sealed at the signing service (adoptionContactFor),
  // where erasure reaches it. consentRecordHtml takes no contact parameter; one
  // passed anyway is ignored.
  const html = consentRecordHtml({
    reference: "UPD-2026-T9001", path: "ai-system", adopterName: BASE.aiName,
    operatorName: OPERATOR, operatorEmail: OPERATOR_EMAIL,
    consent: { at: "2026-11-25T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
  });
  assert.ok(!/>Operator[^<]*<\/td>/.test(html), "no operator row (the AI's own name here happens to contain the word)");
  assert.ok(!html.includes(OPERATOR) && !html.includes(OPERATOR_EMAIL));
  assert.ok(!html.toLowerCase().includes("zxq"));
});

test("[public issue heading] the section is headed Operator, not Human Steward", () => {
  const text = body({ ...BASE, submissionType: "steward" });
  assert.match(text, /^### Operator$/m);
  assert.ok(!text.includes("Human Steward"));
});

test("[private consent record, ordinary AI] 'Adopter (as recorded)' is the AI's name", () => {
  assert.strictEqual(aiConsentRecordName({ ...BASE, submissionType: "steward" }), BASE.aiName);
  const html = consentRecordHtml({
    reference: "UPD-2026-T9003", path: "ai-system",
    adopterName: aiConsentRecordName(BASE), consent: null,
  });
  assert.ok(html.includes(BASE.aiName));
});

test("[private consent record, single-individual AI] the name is withheld, never recorded", () => {
  const d = { ...BASE, submissionType: "independent", servesSingleIndividual: true };
  assert.strictEqual(aiConsentRecordName(d), AI_NAME_WITHHELD);
  assert.strictEqual(AI_NAME_WITHHELD, "(name withheld — commitment route)");
  const html = consentRecordHtml({
    reference: "UPD-2026-T9004", path: "ai-system", adopterName: aiConsentRecordName(d), consent: null,
  });
  assert.ok(!html.includes(BASE.aiName), "the AI's name never reaches the private record");
});

test("[private consent record, no operator] no empty operator row", () => {
  const html = consentRecordHtml({ reference: "UPD-2026-T9002", path: "person", adopterName: "X", consent: null });
  assert.ok(!html.includes("Operator (private contact)"));
});
