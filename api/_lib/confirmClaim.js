// api/_lib/confirmClaim.js — single-use confirmation links (site side).
//
// A confirmation token creates at most one adoption, however many times or
// however concurrently its link is opened. The signing service holds one claim
// per token (upd-signing-service: POST/PUT/DELETE /confirm-claim, POST
// /confirm-claim/<id>/send). The site never sends it the token: only
//
//   claim_id = HMAC-SHA256(ADOPT_TOKEN_SECRET, "confirm-claim|" + payload segment)
//
// keyed rather than a plain hash, because the payload holds the name and a
// millisecond timestamp, so a plain hash could be brute-forced for a known name.
// Nothing here logs the token, the claim_id, a name, an email or a salt.
//
// Every call returns { ok: true, status, json } for an HTTP answer, or
// { ok: false, reason } when the service could not be asked ("not_configured",
// "timeout", "network"). Callers fail CLOSED on { ok: false }.

import { createHmac } from "node:crypto";

const TIMEOUT_MS = 5000;

export function claimIdFor(token) {
  const secret = process.env.ADOPT_TOKEN_SECRET;
  if (!secret) throw new Error("ADOPT_TOKEN_SECRET is not configured");
  const payloadSegment = String(token).split(".")[0];
  return createHmac("sha256", secret).update(`confirm-claim|${payloadSegment}`).digest("hex");
}

async function call(method, path, body, env) {
  const base = env.UPD_SIGNING_SERVICE_URL;
  const token = env.UPD_SIGNING_SERVICE_TOKEN;
  if (!base || !token) return { ok: false, reason: "not_configured" };
  try {
    const res = await fetch(`${base.replace(/\/+$/, "")}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text();
    let json = null;
    try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    return { ok: true, status: res.status, json };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, reason: timedOut ? "timeout" : "network" };
  }
}

// The real client. Tests inject a fake with the same four methods.
export function serviceClaims(env = process.env) {
  return {
    claim: (claimId, exp) => call("POST", "/confirm-claim", { claim_id: claimId, exp }, env),
    finalize: (claimId, result) => call("PUT", `/confirm-claim/${claimId}`, { result }, env),
    release: (claimId) => call("DELETE", `/confirm-claim/${claimId}`, undefined, env),
    countSend: (claimId) => call("POST", `/confirm-claim/${claimId}/send`, undefined, env),
  };
}

// The issue number, recovered from a stored issue URL (…/issues/<n>), for the
// confirmation page's verification polling on a second opening.
export function issueNumberFrom(url) {
  const m = /\/issues\/(\d+)(?:[/?#].*)?$/.exec(String(url || ""));
  return m ? Number(m[1]) : null;
}
