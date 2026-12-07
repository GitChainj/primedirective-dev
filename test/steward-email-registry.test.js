// The Steward's verification email carries the one-click registry link and the
// business number for a registered organisation only (decided 2026-12-06): the
// organisation path with a type the server's isRegisteredOrgType accepts —
// company, nonprofit, public body, all legal entities. Every other adopter keeps
// the adoption-contact route: an unregistered group, and every Founding Venture
// sub-type (sole proprietor, solopreneur, founder), which adopt on the person
// path. Neither the number nor the link is ever logged.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

process.env.SITE_URL = "https://primedirective.dev";
const { stewardRegistryDetails, isRegisteredOrgType } = await import("../api/_lib/adoptionCore.js");
const { stewardVerificationHtml } = await import("../api/_lib/email.js");

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const REF = "UPD-2026-0042";
const ISSUE = "https://github.com/example/repo/issues/42";
const UK = "https://find-and-update.company-information.service.gov.uk";

const company = { orgType: "registered-company", country: "United Kingdom", businessNumber: " 01234567 ", platformRuleDeclared: true };
const OPERATOR_RULE = "The Mark shows OPERATOR once the organisation is verified and has declared the Platform Rule.";

test("an incorporated organisation: the email carries the registry link, the business number and the declaration", () => {
  const registry = stewardRegistryDetails("organisation", company);
  assert.deepStrictEqual(registry, { registryLabel: "United Kingdom", registryUrl: UK, businessNumber: "01234567", platformRuleDeclared: true });
  const html = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry });
  assert.ok(html.includes(`<strong>Registry:</strong> United Kingdom &mdash; <a href="${UK}" style="color:#2e6b9e">search the registry &rarr;</a>`));
  assert.ok(html.includes("<strong>Business / registration number:</strong> 01234567"));
  assert.ok(html.includes("<strong>Platform Rule declared:</strong> yes"));
  assert.ok(html.includes(`Check the number against the registry, then add the <code>org-verified</code> label. ${OPERATOR_RULE}`));
  assert.ok(!html.includes("organisation Mark"), "one Mark, two labels");
  // An organisation that has not declared is shown as such, so the Steward knows it stays ADOPTER.
  const undeclared = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry: stewardRegistryDetails("organisation", { ...company, platformRuleDeclared: false }) });
  assert.ok(undeclared.includes("<strong>Platform Rule declared:</strong> no"));
  assert.ok(!html.includes("adoption-contact"), "one click: the CLI line is not needed");
  for (const t of ["registered-nonprofit", "government"]) {
    assert.ok(stewardRegistryDetails("organisation", { ...company, orgType: t }).registryUrl, t);
  }
});

test("a sole trader, any Founding Venture sub-type, or an unregistered group: no registry link, the current route", () => {
  for (const subtype of ["sole-proprietor", "solopreneur", "founder"]) {
    const d = { tier: "venture", ventureSubtype: subtype, country: "United Kingdom", businessNumber: "01234567" };
    assert.strictEqual(stewardRegistryDetails("person", d), null, subtype);
  }
  assert.strictEqual(stewardRegistryDetails("organisation", { ...company, orgType: "unregistered" }), null);
  assert.strictEqual(stewardRegistryDetails("ai-system", company), null);
  const html = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry: null });
  assert.ok(!html.includes(UK) && !html.includes("01234567") && !html.includes("Registry:"));
  assert.ok(html.includes(`upd-signing-service adoption-contact ${REF}`));
  assert.ok(html.includes(`Once verified, add the <code>org-verified</code> label. ${OPERATOR_RULE}`));
});

test("a country not in registries.json: the registry named as plain text, no link, the CLI line kept", () => {
  const registry = stewardRegistryDetails("organisation", { ...company, country: "Atlantis" });
  assert.deepStrictEqual(registry, { registryLabel: "Atlantis", registryUrl: null, businessNumber: "01234567", platformRuleDeclared: true });
  const html = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry });
  assert.ok(html.includes("<strong>Registry:</strong> Atlantis</p>"));
  assert.ok(html.includes(`upd-signing-service adoption-contact ${REF}`));
  assert.ok(!/search the registry/.test(html));
});

test("a missing number reads 'not provided'; every value is escaped", () => {
  const none = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry: stewardRegistryDetails("organisation", { ...company, businessNumber: "" }) });
  assert.ok(none.includes("<strong>Business / registration number:</strong> not provided"));
  const evil = stewardVerificationHtml({ reference: REF, issueUrl: ISSUE, registry: { registryLabel: "<b>X</b>", registryUrl: null, businessNumber: `"><script>1</script>` } });
  assert.ok(!evil.includes("<script>") && !evil.includes("<b>X</b>"));
  assert.ok(evil.includes("&lt;b&gt;X&lt;/b&gt;") && evil.includes("&quot;&gt;&lt;script&gt;"));
});

test("the client's registered types and the server's isRegisteredOrgType are the same list", () => {
  const src = read("src", "Adopt.jsx");
  const block = /const ORG_TYPE_OPTIONS = \[([\s\S]*?)\];/.exec(src)[1];
  const options = [...block.matchAll(/\{\s*value:\s*"([^"]+)"[^}]*registered:\s*(true|false)\s*\}/g)]
    .map((m) => ({ value: m[1], registered: m[2] === "true" }));
  assert.strictEqual(options.length, 4);
  const clientRegistered = options.filter((o) => o.registered).map((o) => o.value).sort();
  const serverRegistered = options.map((o) => o.value).filter(isRegisteredOrgType).sort();
  assert.deepStrictEqual(clientRegistered, serverRegistered);
  assert.deepStrictEqual(serverRegistered, ["government", "registered-company", "registered-nonprofit"]);
  // The server knows no other registered type the client cannot offer.
  const core = read("api", "_lib", "adoptionCore.js");
  const serverList = /export const isRegisteredOrgType = \(t\) =>\s*([^;]+);/.exec(core)[1];
  assert.deepStrictEqual([...serverList.matchAll(/"([^"]+)"/g)].map((m) => m[1]).sort(), serverRegistered);
});

test("neither the business number nor the registry link is ever logged", () => {
  for (const file of [["api", "_lib", "email.js"], ["api", "adopt-confirm.js"], ["api", "_lib", "adoptionCore.js"]]) {
    for (const line of read(...file).split("\n").filter((l) => /console\.(log|info|warn|error|debug)/.test(l))) {
      assert.ok(!/businessNumber|business_number|registryUrl|registry_url|registry\b/.test(line), `${file.join("/")}: ${line.trim()}`);
    }
  }
});
