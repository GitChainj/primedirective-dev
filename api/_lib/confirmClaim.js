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

// Canonical by construction: the token's signature is an HMAC over the payload
// segment's EXACT string, so the payload segment cannot be respelled and still
// verify. The signature segment is decoded leniently (padding, base64 alphabet,
// extra segments), but it is not part of the claim_id — every spelling that
// verifies maps to the same claim (pinned by test/adopt-challenge-single-use.test.js).
export function claimIdFor(token) {
  const secret = process.env.ADOPT_TOKEN_SECRET;
  if (!secret) throw new Error("ADOPT_TOKEN_SECRET is not configured");
  const payloadSegment = String(token).split(".")[0];
  return createHmac("sha256", secret).update(`confirm-claim|${payloadSegment}`).digest("hex");
}

// The claim for an AI adoption CHALLENGE (single-use proof-of-possession), in
// the same store as confirmation links, with a DIFFERENT domain prefix from
// "confirm-claim|", so a challenge claim and a confirmation-link claim can never
// share a claim_id.
//
// CANONICAL INPUT ONLY. It takes the MAC the server RECOMPUTED during
// verification (verifyAdoptionPossession's `mac`, lowercase hex), never the
// client's challenge.mac string: the client's MAC is decoded leniently, so a
// replay could respell it, still verify, and — if the string were hashed —
// land on a different claim_id and create a second adoption.
export function claimIdForChallenge(verifiedMacHex) {
  const secret = process.env.ADOPT_TOKEN_SECRET;
  if (!secret) throw new Error("ADOPT_TOKEN_SECRET is not configured");
  if (typeof verifiedMacHex !== "string" || !/^[0-9a-f]{64}$/.test(verifiedMacHex)) {
    throw new Error("a verified MAC (64 lowercase hex) is required");
  }
  return createHmac("sha256", secret).update(`adopt-challenge-claim|${verifiedMacHex}`).digest("hex");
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
