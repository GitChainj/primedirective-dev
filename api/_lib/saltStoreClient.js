// api/_lib/saltStoreClient.js — client for the signing service's adopter-salt store.
//
// Mirrors api/_lib/attestation.js requestAttestation: the same URL/token env
// vars, the same 6s timeout, and the same never-throw contract. The difference
// is the caller's intent — a non-ok result is FATAL to a non-AI adoption, so the
// caller wraps it in SaltStoreUnavailableError and refuses to publish anything.
//
// The salt and the name travel in the request body and NOWHERE else: never
// logged, never returned in a result, never put in an error message.

const TIMEOUT_MS = 6000;

export function saltStoreConfigured(env = process.env) {
  return Boolean(env.UPD_SIGNING_SERVICE_URL && env.UPD_SIGNING_SERVICE_TOKEN);
}

export class SaltStoreUnavailableError extends Error {
  constructor(result) {
    super(`adopter salt store unavailable: ${result && result.reason} (status ${result && result.status})`);
    this.name = "SaltStoreUnavailableError";
    this.status = result && result.status;
    this.reason = result && result.reason;
  }
}

// PUT the (reference -> name, salt) record. Never throws. Returns
// { ok: true, status: 201 } on 201, with `prefsKey` added ONLY when the signing
// service minted one (the adopter's preferences key, returned once here); the
// field is ABSENT, not undefined, otherwise. This differs ON PURPOSE from the
// adopt-confirm response convention in this same step (where `expires` and
// `prefs_key` are always present, null when unset): those are consumed by a page
// that branches on them, so a stable shape matters; this is an internal return
// read by one caller, where absent and undefined are identical, and leaving the
// no-key shape untouched preserves backwards compatibility with existing callers
// and tests. Otherwise { ok: false, status, reason } with reason one of
// "not_configured" | "timeout" | "network" | `http_<status>`. Not configured ->
// no fetch is attempted.
export async function putAdopterSalt(
  { reference, name, saltHex, email, remind, updates, display, expires, disclosureVersion },
  env = process.env,
) {
  if (!saltStoreConfigured(env)) return { ok: false, status: 0, reason: "not_configured" };

  // Only the fields actually present are sent. email travels ONLY when a
  // reminder or updates opt-in needs it (the caller gates this); otherwise it is
  // used for the confirmation flow and never reaches the store.
  const body = { reference, name, salt: saltHex };
  if (expires) body.expires = expires;
  if (email) body.email = email;
  if (remind !== undefined) body.remind = Boolean(remind);
  if (updates !== undefined) body.updates = Boolean(updates);
  if (display !== undefined) body.display = Boolean(display);
  if (disclosureVersion) body.disclosure_version = disclosureVersion;

  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + "/adopter-salt";
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}`,
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 201) {
      // The prefs_key is minted and returned once, here; we pass it back to be
      // threaded into the welcome-email link and never store it. A 201 without a
      // body (older service) simply yields no key.
      let prefsKey;
      try { prefsKey = (await res.json())?.prefs_key; } catch { /* body optional */ }
      const result = { ok: true, status: 201 };
      if (typeof prefsKey === "string") {
        result.prefsKey = prefsKey; // omitted when absent
      } else {
        // Not an error — the adoption succeeded — but this adopter will get no
        // preferences link and the key cannot be re-minted, and nobody would ever
        // learn it happened without this line. Reference only, never the key.
        console.warn(`adopter-salt PUT returned 201 with no prefs_key for ${reference} — the welcome email will carry no preferences link and the key cannot be re-minted; the Steward must act for this adopter.`);
      }
      return result;
    }
    return { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
}

// Undo a salt record this site has only just written, when GitHub REFUSED to
// create the public issue it was written for (upd-signing-service
// POST /adopter-salt/<reference>/undo: service token; refused unless written
// within five minutes and no finalised claim names the reference). Returns
// { ok: true } on 204, otherwise { ok: false, status, reason }. Never throws.
export async function undoAdopterSalt(reference, env = process.env) {
  if (!saltStoreConfigured(env)) return { ok: false, status: 0, reason: "not_configured" };
  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + `/adopter-salt/${encodeURIComponent(reference)}/undo`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status === 204 ? { ok: true, status: 204 } : { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
}

// ── Adoption contacts ──
// The private contact behind an adoption — the AI's operator, or the
// organisation's representative — sealed at the signing service for the Steward
// alone (PUT /adoption-contact; upd-signing-service e128aaa). Stored BEFORE the
// public issue; a non-ok result is fatal to the adoption, which the caller turns
// into AdoptionContactUnavailableError. Like the salt, the contact travels in the
// request body and nowhere else: never logged, returned or put in an error.

export class AdoptionContactUnavailableError extends Error {
  constructor(result) {
    super(`adoption contact store unavailable: ${result && result.reason} (status ${result && result.status})`);
    this.name = "AdoptionContactUnavailableError";
    this.status = result && result.status;
    this.reason = result && result.reason;
  }
}

// PUT { reference, kind, expires, ...fields }. Never throws. { ok: true,
// status: 201 } on 201, otherwise { ok: false, status, reason } with reason
// "not_configured" | "timeout" | "network" | `http_<status>`.
export async function putAdoptionContact({ reference, kind, expires, fields }, env = process.env) {
  if (!saltStoreConfigured(env)) return { ok: false, status: 0, reason: "not_configured" };
  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + "/adoption-contact";
  try {
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}`,
      },
      body: JSON.stringify({ reference, kind, expires, ...fields }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status === 201 ? { ok: true, status: 201 } : { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
}

// Undo a contact this site has only just written, when GitHub refused the issue
// (POST /adoption-contact/<reference>/undo; the same rules as the salt undo).
// { ok: true } on 204, otherwise { ok: false, status, reason }. Never throws.
export async function undoAdoptionContact(reference, env = process.env) {
  if (!saltStoreConfigured(env)) return { ok: false, status: 0, reason: "not_configured" };
  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + `/adoption-contact/${encodeURIComponent(reference)}/undo`;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.status === 204 ? { ok: true, status: 204 } : { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
}
