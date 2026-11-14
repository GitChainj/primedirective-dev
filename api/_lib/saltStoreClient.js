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
// { ok: true, status: 201 } only on 201; otherwise { ok: false, status, reason }
// with reason one of "not_configured" | "timeout" | "network" | `http_<status>`.
// Not configured -> no fetch is attempted.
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
    if (res.status === 201) return { ok: true, status: 201 };
    return { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
}
