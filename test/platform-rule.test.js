// The organisation's Platform Rule declaration (Governing Regulations §5.3).
//
// One required checkbox, shown and required ONLY for the types that can become
// OPERATOR (company, nonprofit, public body); an unregistered group never sees
// it, is never asked, and always bears ADOPTER. Its label quotes §5.3 word for
// word. The adoption issue records it as a boolean plus the Regulations
// revision; the curator reads it back; the one shared function gives OPERATOR
// only when the organisation is also org-verified. Records without it stay ADOPTER.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import {
  PLATFORM_RULE_LEAD, PLATFORM_RULE_TEXT, PLATFORM_RULE_REVISION, platformRuleIssueLine, parsePlatformRuleDeclaration,
} from "../src/lib/platformRule.js";
import { validate, buildSections } from "../api/_lib/adoptionCore.js";
import { confirmResponseBody } from "../api/_lib/confirmResponse.js";
import { deriveMarkLabel } from "../scripts/curate-ledger.mjs";
import { markLabelFor } from "../src/lib/markLabel.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");

const ORG = {
  organisationName: "Qpr Ltd", orgType: "registered-company", country: "United Kingdom", businessNumber: "01234567",
  representativeName: "Rep", representativeRole: "Director", email: "rep@example.org", size: "2-10",
  platformRuleDeclared: true,
  ageConfirmed: true,
};
const UNREGISTERED = { ...ORG, orgType: "unregistered", country: "", businessNumber: "" };
const REGISTERED_TYPES = ["registered-company", "registered-nonprofit", "government"];

test("the label: the approved lead-in, then §5.3's Platform Rule word for word from the vendored Revision 2", () => {
  assert.strictEqual(PLATFORM_RULE_LEAD, "We declare that the Platform Rule (Governing Regulations §5.3) applies to our organisation:");
  const rev2 = read("src", "legal", "governing-regulations-rev2.md").split("\n");
  const i = rev2.findIndex((l) => l.startsWith("5.3 "));
  const quote = rev2.slice(i + 1).find((l) => l.startsWith("> "));
  assert.strictEqual(PLATFORM_RULE_TEXT, quote.slice(2));
  assert.strictEqual(PLATFORM_RULE_REVISION, 2);
});

test("the form shows and requires the box only for the types that can become OPERATOR", () => {
  const src = read("src", "Adopt.jsx");
  const form = src.slice(src.indexOf("function OrganisationForm"), src.indexOf("function AISystemForm"));
  assert.match(form, /const registered = isRegisteredOrgType\(data\.orgType\);/);
  assert.match(form, /\(!registered \|\| data\.platformRuleDeclared === true\);/, "required only when registered");
  assert.match(form, /\{registered && \(\s*<label className="adopt-form-toggle adopt-platform-rule">/, "shown only when registered");
  assert.match(form, /<strong>\{PLATFORM_RULE_LEAD\}<\/strong>/);
  assert.match(form, /"\{PLATFORM_RULE_TEXT\}"/);
  // Placed after the AI-deployment questions, before the optional affirmation.
  const box = form.indexOf("adopt-platform-rule");
  assert.ok(box > form.indexOf('update("deploysAI"') && box < form.indexOf("Optional affirmation"));
});

test("the server: a registered organisation must declare; an unregistered group is never asked", () => {
  for (const orgType of REGISTERED_TYPES) {
    assert.strictEqual(validate("organisation", { ...ORG, orgType }), null, orgType);
    for (const v of [false, undefined, "true", 1]) {
      assert.strictEqual(validate("organisation", { ...ORG, orgType, platformRuleDeclared: v }), "The Platform Rule declaration is required", `${orgType} ${v}`);
    }
  }
  for (const v of [true, false, undefined]) {
    assert.strictEqual(validate("organisation", { ...UNREGISTERED, platformRuleDeclared: v }), null, `unregistered ${v}`);
  }
});

test("the issue records it for a registered organisation, as a boolean and the revision; an unregistered group records nothing", () => {
  const body = buildSections("organisation", ORG).join("\n");
  assert.ok(body.includes("### Platform Rule\n**Platform Rule declared:** yes (Governing Regulations, Revision 2)"));
  assert.deepStrictEqual(parsePlatformRuleDeclaration(body), { declared: true, revision: 2 });
  const unreg = buildSections("organisation", { ...UNREGISTERED, platformRuleDeclared: true }).join("\n");
  assert.ok(!unreg.includes("Platform Rule"), "never asked, nothing recorded");
  assert.deepStrictEqual(parsePlatformRuleDeclaration(unreg), { declared: false, revision: null });
  assert.strictEqual(platformRuleIssueLine(false), "**Platform Rule declared:** no (Governing Regulations, Revision 2)");
  assert.deepStrictEqual(parsePlatformRuleDeclaration(platformRuleIssueLine(false)), { declared: false, revision: 2 });
});

test("both outcomes: verified + declared gives OPERATOR; verified without a declaration stays ADOPTER", () => {
  const labels = (...l) => ({ labels: l.map((name) => ({ name })) });
  const declared = { path: "organisation", ...(() => { const p = parsePlatformRuleDeclaration(buildSections("organisation", ORG).join("\n")); return { platform_rule_declared: p.declared }; })() };
  assert.strictEqual(deriveMarkLabel(labels("org-verified"), declared, "confirmed"), "OPERATOR");
  assert.strictEqual(deriveMarkLabel(labels(), declared, "provisional"), "ADOPTER", "declared, not yet verified");
  // An existing record: its issue has no Platform Rule line.
  const existing = { path: "organisation", platform_rule_declared: parsePlatformRuleDeclaration("### Organisation Type\nRegistered company").declared };
  assert.strictEqual(deriveMarkLabel(labels("org-verified"), existing, "confirmed"), "ADOPTER", "existing records stay ADOPTER");
  // An unregistered group can never be OPERATOR.
  const unreg = { path: "organisation", platform_rule_declared: parsePlatformRuleDeclaration(buildSections("organisation", UNREGISTERED).join("\n")).declared };
  assert.strictEqual(deriveMarkLabel(labels("org-verified"), unreg, "confirmed"), "ADOPTER");
});

test("the confirmation response carries the declaration for the page's label; the page uses the shared function", () => {
  const base = { issue: { html_url: "u", number: 1 }, reference: "UPD-2026-0101", path: "organisation", data: ORG };
  assert.strictEqual(confirmResponseBody(base).platform_rule_declared, true);
  assert.strictEqual(confirmResponseBody({ ...base, data: { ...ORG, platformRuleDeclared: false } }).platform_rule_declared, false);
  assert.strictEqual(confirmResponseBody({ ...base, data: UNREGISTERED }).platform_rule_declared, false, "unregistered: never");
  assert.strictEqual(confirmResponseBody({ ...base, path: "person", data: { ...ORG } }).platform_rule_declared, false);
  const r = confirmResponseBody(base);
  assert.strictEqual(markLabelFor({ path: r.path, orgVerified: true, platformRuleDeclared: r.platform_rule_declared, status: "confirmed" }), "OPERATOR");
  assert.strictEqual(markLabelFor({ path: r.path, orgVerified: false, platformRuleDeclared: r.platform_rule_declared, status: "confirmed" }), "ADOPTER");
  assert.match(read("src", "AdoptConfirm.jsx"), /platformRuleDeclared: result\?\.platform_rule_declared === true,/);
});
