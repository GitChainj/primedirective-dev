// src/lib/platformRule.js — the organisation's Platform Rule declaration.
//
// Governing Regulations §5.3: OPERATOR certifies the commitment of an
// organisation whose identity the Foundation has confirmed AND which has
// declared that the Platform Rule applies to it. The organisation path records
// that declaration with one required checkbox; the adoption issue records it as
// a boolean plus the Regulations revision; the ledger curator reads it back, and
// the one shared function (src/lib/markLabel.js) gives OPERATOR only when the
// organisation is also org-verified. Approved 2026-12-06.

export const PLATFORM_RULE_REVISION = 2;

// The checkbox's lead-in (approved) …
export const PLATFORM_RULE_LEAD =
  "We declare that the Platform Rule (Governing Regulations §5.3) applies to our organisation:";

// … and §5.3's Platform Rule, word for word from the vendored Revision 2
// (test/platform-rule.test.js checks it against src/legal/governing-regulations-rev2.md).
export const PLATFORM_RULE_TEXT =
  "Adoption is binary. The organisation declares that the Directive applies to every AI deployment it operates — consumer, enterprise, government, defence, internal and research alike. There are no carve-outs, no exceptions and no tiers in which some deployments carry the Directive and others do not.";

// The adoption issue's line, and its parser. Unknown or missing reads as not declared.
export function platformRuleIssueLine(declared) {
  return `**Platform Rule declared:** ${declared === true ? "yes" : "no"} (Governing Regulations, Revision ${PLATFORM_RULE_REVISION})`;
}

export function parsePlatformRuleDeclaration(body) {
  const m = /\*\*Platform Rule declared:\*\*\s*(yes|no)\s*\(Governing Regulations, Revision (\d+)\)/.exec(String(body || ""));
  if (!m) return { declared: false, revision: null };
  return { declared: m[1] === "yes", revision: Number(m[2]) };
}
