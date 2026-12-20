// The 16+ confirmation (Sana's B2 requirement): a required box on every form a
// human submits — Individual, Founding Venture, Organisation, and the AI form
// when an operator submits. The server refuses an adoption without it
// (validate(), AGE_REQUIRED_MESSAGE); the private consent record notes it; it is
// never published. An independent AI adoption, submitted by the AI itself, is
// not asked.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { validate, buildSections, AGE_REQUIRED_MESSAGE } from "../api/_lib/adoptionCore.js";
import { consentRecordHtml } from "../api/_lib/email.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");

const DID = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
const POP = { challenge: { nonce: "x" }, signature: "x" };
const PERSON = { fullName: "Qza Adopter", email: "qza@example.org" };
const ORG_REGISTERED = {
  organisationName: "Qza Ltd", orgType: "registered-company", country: "United Kingdom", businessNumber: "01234567",
  representativeName: "Qza Rep", representativeRole: "Director", email: "rep@example.org", size: "2-10",
  platformRuleDeclared: true,
};
const ORG_UNREGISTERED = { ...ORG_REGISTERED, orgType: "unregistered", country: "", businessNumber: "", platformRuleDeclared: undefined };
const AI_OPERATOR = {
  aiName: "Qza Agent", platform: "Test Platform", adopterDid: DID, submissionType: "steward",
  stewardName: "Qza Operator", stewardEmail: "op@example.org", ...POP,
};
const AI_INDEPENDENT = {
  aiName: "Qza Solo", platform: "Test Platform", adopterDid: DID, submissionType: "independent", briefStatement: "why", ...POP,
};
const CONSENT = { granted: true, at: "2026-12-20T00:00:00Z", disclosureVersion: "consent-disclosure-1.4", identityClass: "public_name" };

test("[server] every path a human submits refuses without the box, and accepts exactly true", () => {
  assert.strictEqual(AGE_REQUIRED_MESSAGE, "Please confirm you are 16 or older.");
  const cases = [
    ["person", PERSON],
    ["organisation", ORG_REGISTERED],
    ["organisation", ORG_UNREGISTERED],
    ["ai-system", AI_OPERATOR],
  ];
  for (const [p, data] of cases) {
    const label = `${p} ${data.orgType || data.submissionType || ""}`;
    assert.strictEqual(validate(p, { ...data, ageConfirmed: true }), null, `${label}: accepted with true`);
    for (const v of [false, undefined, "true", 1]) {
      assert.strictEqual(validate(p, { ...data, ageConfirmed: v }), AGE_REQUIRED_MESSAGE, `${label}: refused with ${String(v)}`);
    }
  }
});

test("[server] an independent AI adoption, submitted by the AI itself, is not asked", () => {
  assert.strictEqual(validate("ai-system", AI_INDEPENDENT), null);
});

test("[consent record] the 'Age confirmed' row: 16 or older, not confirmed, or no row at all", () => {
  const html = (ageConfirmed) => consentRecordHtml({ reference: "UPD-2026-0042", path: "person", consent: CONSENT, ageConfirmed });
  assert.ok(html(true).includes("Age confirmed") && html(true).includes("16 or older"));
  assert.ok(html(false).includes("Age confirmed") && html(false).includes("not confirmed"));
  assert.ok(!html(undefined).includes("Age confirmed"), "nothing passed (an independent AI adoption): no row");
});

test("[never published] the box never reaches the public issue", () => {
  for (const [p, data] of [["person", PERSON], ["organisation", ORG_REGISTERED], ["organisation", ORG_UNREGISTERED]]) {
    const body = buildSections(p, { ...data, ageConfirmed: true }).join("\n");
    assert.ok(!body.includes("ageConfirmed"), `${p}: no field name`);
    assert.ok(!body.includes("16 or older"), `${p}: no age wording`);
  }
});

test("[form] the required box is on every form a human submits, and on the AI form only when an operator submits", () => {
  const src = read("src", "Adopt.jsx");
  assert.match(src, /export const AGE_LABEL = "I am 16 or older\.";/);
  const box = src.slice(src.indexOf("function AgeConfirmBox"), src.indexOf("function PersonForm"));
  assert.match(box, /type="checkbox"/);
  assert.match(box, /\brequired\b/);
  const formOf = (name) => {
    const start = src.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} exists`);
    return src.slice(start, src.indexOf("\nfunction ", start + 1));
  };
  for (const name of ["PersonForm", "VentureForm", "OrganisationForm"]) {
    assert.match(formOf(name), /<AgeConfirmBox data=\{data\} update=\{update\} \/>/, name);
  }
  assert.match(formOf("AISystemForm"), /\{isSteward && <AgeConfirmBox data=\{data\} update=\{update\} \/>\}/, "AI form: operator only");
  assert.strictEqual(src.split("<AgeConfirmBox ").length - 1, 4, "exactly four uses");
});
