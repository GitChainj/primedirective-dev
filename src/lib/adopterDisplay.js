// src/lib/adopterDisplay.js
//
// How an adoption identifies itself on the public register and the verify page.
//
// A legacy or ai-system row carries a cleartext name and shows it. A v2.1
// commitment row carries no name — the adopter's identity is a salted commitment
// published in place of it — so the reference stands in as the headline and the
// commitment is shown as its own field. Pure and browser-safe: no imports, no
// crypto, no DOM.

export function adopterDisplay(row) {
  // name present (legacy / ai-system) → show it; else a commitment row.
  if (row && row.name) return { kind: "name", headline: row.name, commitment: null };
  const c = row && row.adopter_commitment ? String(row.adopter_commitment) : null;
  return { kind: "commitment", headline: row && row.reference ? row.reference : "", commitment: c };
}

export const COMMITMENT_LABEL = "Adopter commitment";
