// api/_lib/liveness.js
//
// The four-state liveness derivation (R6b), extracted VERBATIM from
// verify-challenge.js so that endpoint and the preferences read proxy share ONE
// source of truth. Pure: it does no I/O and takes a LEDGER ROW (status + expires)
// -> { live, reason }. A caller that holds only a subset (e.g. the preferences
// proxy, which has expires but no ledger status) builds a MINIMAL row to call it
// rather than widening this contract — loosening the input here would change what
// verify-challenge accepts.

// ── Which ledger statuses may answer a challenge ──
//
// A WHITELIST, so this fails CLOSED on a status it does not recognise.
//
// Both current values are live. `provisional` must pass: it means a registered
// organisation is still awaiting the Steward's org-verified label, which says
// nothing about whether the adopter controls its key — and key control is the
// only thing a challenge establishes.
//
// The point of a whitelist rather than a blacklist is the status that does not
// exist yet. The curator's deriveStatus() emits four statuses today — confirmed
// and provisional (live), plus the terminal revoked and withdrawn, which this
// function refuses explicitly with distinct reasons (R6b-live, 2026-11-03). Any
// FIFTH status added later is refused automatically by not being in the
// whitelist, without anyone having to remember this file. That is the whole
// reason it is written this way.
export const LIVE_STATUSES = new Set(["confirmed", "provisional"]);

export const NOT_LIVE_REASON =
  "the adoption record for this reference is not in a state that can answer a challenge";

// R6b: four-state liveness. Terminal statuses (revoked / withdrawn) and the
// 12-month lifetime each refuse, with a DISTINCT reason so a caller learns WHY,
// not merely that it failed. "lapsed" is derived live here from the row's
// `expires` date — the status whitelist can't see time, so a row still labelled
// confirmed but past its term must be caught by this date check.
//
// A row with no status at all is treated as confirmed, matching statusForSeed()
// in scripts/curate-ledger.mjs — the three founding records predate the field.
// Returns { live, reason }. Fail-closed: any status the whitelist does not know
// is refused.
export function liveness(row, now = Date.now()) {
  const status = row && row.status ? String(row.status).trim() : "";
  if (status === "revoked") return { live: false, reason: "this adoption has been revoked by the Foundation" };
  if (status === "withdrawn") return { live: false, reason: "this adoption has been withdrawn by the adopter" };
  if (status !== "" && !LIVE_STATUSES.has(status)) return { live: false, reason: NOT_LIVE_REASON };
  // Status is live (confirmed / provisional / absent) — now check the lifetime.
  const rawExpires = row && row.expires;
  if (rawExpires != null && String(rawExpires).trim() !== "") {
    const end = Date.parse(`${String(rawExpires).trim()}T23:59:59.999Z`); // live through the whole expiry day
    if (!Number.isFinite(end)) {
      // A PRESENT but unparseable expiry is corrupt Foundation data — fail closed and loud,
      // never silently live. (A MISSING expiry is the founding-records case, allowed above.)
      return { live: false, reason: "this adoption record has an invalid expiry date and cannot answer a challenge" };
    }
    if (now > end) {
      return { live: false, reason: "this adoption has lapsed — its 12-month term has expired and it must be recommitted" };
    }
  }
  return { live: true, reason: null };
}
