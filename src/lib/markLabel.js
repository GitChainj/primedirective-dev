// src/lib/markLabel.js — the ONE place that decides the Conscience Mark's label.
//
// One Mark, two labels. Every adopter's Mark bears ADOPTER. It bears OPERATOR
// only when ALL of these hold (Governing Regulations §3.3, §5.3):
//   - the adoption is an organisation's;
//   - the Foundation has confirmed its identity against a public business
//     registration (the Steward's org-verified label);
//   - it has declared that the Platform Rule applies to it (recorded with the
//     adoption — see the organisation path);
//   - the adoption has not been revoked or withdrawn.
// Anything missing, unknown or malformed gives ADOPTER: the label fails safe.
//
// Used by the ledger curator (scripts/curate-ledger.mjs, which publishes the
// result as the row's unhashed mark_label), by /adopt/confirm, and — through the
// published mark_label — by /verify. Pure: no I/O.

export const MARK_LABELS = Object.freeze(["ADOPTER", "OPERATOR"]);

const ENDED = new Set(["revoked", "withdrawn"]);

export function markLabelFor({ path, orgVerified, platformRuleDeclared, status } = {}) {
  const operator = path === "organisation"
    && orgVerified === true
    && platformRuleDeclared === true
    && !ENDED.has(status);
  return operator ? "OPERATOR" : "ADOPTER";
}

// A published ledger row's label, as the curator recorded it. Anything but an
// exact "OPERATOR" (an older row with no field, a typo, a tampered value) reads
// as ADOPTER, and an ended record never reads as OPERATOR.
export function markLabelFromRow(row) {
  if (!row || ENDED.has(row.status)) return "ADOPTER";
  return row.mark_label === "OPERATOR" ? "OPERATOR" : "ADOPTER";
}
