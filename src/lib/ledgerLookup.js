// src/lib/ledgerLookup.js — find a public ledger row (public/api/adoptions.json)
// by its adoption reference or by its salted adopter commitment. Used by the
// verify page (src/wiki/ConsciencePortal.jsx); plain JS so it is testable.
//
// A commitment row carries its commitment under `adopter_commitment`, the field
// scripts/curate-ledger.mjs writes (orderedRow) and src/lib/adopterDisplay.js
// reads. A legacy (name) row has no such field and is never matched by one.

export function findByReference(ledger, reference) {
  return ledger.find((a) => String(a.reference).trim().toUpperCase() === reference) || null;
}

export function findByCommitment(ledger, commitment) {
  return ledger.find((a) => typeof a.adopter_commitment === "string"
    && a.adopter_commitment.trim().toLowerCase() === commitment) || null;
}
