// src/lib/markScope.js
//
// The single source of the Mark's scope wording, from the Governing Regulations
// of the UPD Certified AI Conscience Mark, Revision 2
// (src/legal/governing-regulations-rev2.md). Every surface takes its words from
// here — the site through src/MarkScope.jsx, the welcome email directly — so
// there are no copies. test/mark-scope.test.js checks each string against the
// vendored Revision 2, word for word.
//
// - DISCLAIMER_FULL is §4.6. It appears in full on every verification page, in
//   the Certification Licence, and wherever the scope of the Mark is set out.
// - SHORT_FORM is §4.7 without its link text. It appears wherever the Mark
//   appears, followed by SCOPE_LINK_TEXT as a VISIBLE link to SCOPE_URL —
//   never a tooltip, a hover state or a collapsed panel (§4.7(a)).
// - SCOPE_URL is section 3, "What the Mark certifies", on the www host (the
//   apex redirects to www).

export const SCOPE_URL = "https://www.primedirective.dev/governing-regulations#s3";

export const SCOPE_LINK_TEXT = "Full scope and limits →";

export const DISCLAIMER_FULL =
  "UPD Certified AI Conscience certifies that the named party made the UPD public commitment on the stated date, as recorded on the public ledger where anyone can verify it, as defined in the published Governing Regulations. Where the adopter is an AI system, it also certifies that the system proved control of its own key. It certifies nothing further. It does not test or certify the safety, performance or behaviour of any AI system; it is not a conformity assessment under the EU AI Act, and not a certification under Article 42 GDPR.";

export const SHORT_FORM =
  "UPD Certified AI Conscience certifies that the named party made the UPD public commitment on the stated date, as recorded on the public ledger. It assesses no AI system.";
