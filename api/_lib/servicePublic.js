// api/_lib/servicePublic.js — republishing the signing service's two PUBLIC
// lists under the host every attestation names (ATTESTATION_BASE):
//
//   /revocations.json   ← service GET /revocations.json   (signed by the intermediate)
//   /attestations.log   ← service GET /attestations.log   (hash-chained JSONL)
//
// Both are public at the service and carry their own proof — the list its
// signature, the log its hash chain — which the verifier checks; so this passes
// the bytes through unchanged and adds nothing. No token is sent: these routes
// need none, and the service token has no business on a public read. The
// service's host stays in the server environment, out of public config.
//
// Never throws.

import { createRateLimiter, clientIp } from "./rateLimit.js";

const TIMEOUT_MS = 6000;

export const UNAVAILABLE_MESSAGE = "This list cannot be fetched right now. Please try again later.";

// Resolves { ok: true, text } | { ok: false, reason }.
export async function fetchServicePublic(servicePath, env = process.env, { fetchImpl = fetch } = {}) {
  const base = env.UPD_SIGNING_SERVICE_URL;
  if (typeof base !== "string" || base.length === 0) return { ok: false, reason: "not_configured" };
  try {
    const res = await fetchImpl(base.replace(/\/+$/, "") + servicePath, {
      method: "GET",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 200) return { ok: true, text: await res.text() };
    return { ok: false, reason: `http_${res.status}` };
  } catch (err) {
    return { ok: false, reason: err && err.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
}

// One handler shape for both lists. `check(text)` returns true when the body is
// what the list must be; anything else is a 503, never served.
// deps (tests only): fetchText() → the fetchServicePublic result; limiter.
export function makeServicePublicHandler({ servicePath, contentType, check, label }, deps = {}) {
  const fetchText = deps.fetchText || (() => fetchServicePublic(servicePath));
  // A verifier reads each list once per verification.
  const limit = deps.limiter || createRateLimiter({ max: 60, windowMs: 60 * 1000 });

  return async function handler(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Cache-Control", "no-store");

    if (req.method !== "GET" && req.method !== "HEAD") {
      res.setHeader("Allow", "GET, HEAD");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const source = clientIp(req);
    if (limit.limited(source)) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds(source)));
      return res.status(429).json({ error: "Too many requests. Please slow down." });
    }

    const got = await fetchText();
    if (!got || !got.ok) {
      console.error(`${label} not served:`, got && got.reason);
      return res.status(503).json({ error: UNAVAILABLE_MESSAGE });
    }
    if (!check(got.text)) {
      console.error(`${label} not served: the service returned something that is not the list.`);
      return res.status(503).json({ error: UNAVAILABLE_MESSAGE });
    }
    res.setHeader("Content-Type", contentType);
    return res.status(200).send(req.method === "HEAD" ? "" : got.text);
  };
}

// The revocation list must be a JSON object with an entries array; its
// signature is the verifier's to check.
export function isRevocationList(text) {
  try {
    const list = JSON.parse(text);
    return !!list && typeof list === "object" && !Array.isArray(list) && Array.isArray(list.entries);
  } catch {
    return false;
  }
}

// The log is JSON lines, possibly none yet; its chain is the verifier's to check.
export function isLogText(text) {
  if (typeof text !== "string") return false;
  return text.split("\n").filter((l) => l.trim() !== "").every((l) => {
    try { JSON.parse(l); return true; } catch { return false; }
  });
}
