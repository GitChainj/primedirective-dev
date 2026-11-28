// src/lib/referenceOrder.js — the shape and the order of adoption references.
//
// One definition, imported by the api/ functions, the Vite build and
// scripts/curate-ledger.mjs.
//
// UPD-YYYY-NNNN is a MINIMUM width: the serial is zero-padded to four digits and
// widens past 9999 (UPD-2026-10000 and beyond) — there is no annual cap. The
// same pattern as upd-signing-service src/server.js. The T form
// (UPD-YYYY-T<seconds>) is legacy: still read, for records that carry it, and
// never issued again — every new reference comes from the signing service.

export const REFERENCE_PATTERN = /^UPD-\d{4}-(\d{4,}|T\d{1,15})$/;

// { year, serial, t } for a valid reference (t: the legacy timestamp form), or
// null. Serials are numbers, so 10000 compares above 9999.
export function parseReference(ref) {
  if (typeof ref !== "string" || !REFERENCE_PATTERN.test(ref)) return null;
  const [, year, rest] = /^UPD-(\d{4})-(.+)$/.exec(ref);
  const t = rest.startsWith("T");
  return { year: Number(year), serial: Number(t ? rest.slice(1) : rest), t };
}

// Year, then serial as a number; within a year, numbered references come before
// the legacy T form. Anything unparseable sorts last, by plain string order, so
// a sort never throws on a malformed row.
export function compareReferences(a, b) {
  const pa = parseReference(a);
  const pb = parseReference(b);
  if (!pa || !pb) {
    if (pa) return -1;
    if (pb) return 1;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  }
  if (pa.year !== pb.year) return pa.year - pb.year;
  if (pa.t !== pb.t) return pa.t ? 1 : -1;
  return pa.serial - pb.serial;
}

// Shown on both ledgers (src/App.jsx and src/wiki/WikiLedger.jsx).
export const REFERENCE_GAP_NOTE =
  "Reference numbers are issued in order. A number can be skipped when an adoption is started but not completed, so a gap in the sequence does not mean a record is missing.";
