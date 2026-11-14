// src/lib/adoptionTerm.js
//
// The 12-month term: expires = adoption date + 12 months, as YYYY-MM-DD.
//
// The signing-service salt record (for the daily grace-close erase job) and the
// public ledger row must agree on this value, so the date logic lives in ONE
// place. scripts/curate-ledger.mjs derives the ledger row's `expires` with the
// same rule; test/adoption-term.test.js pins the two to identical output so they
// can never drift. Pure and browser-safe: no imports, no Date.now().
export function expiresFromDate(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!m) return null;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, (mo - 1) + 12, d));
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
}
