// api/adopter-prefs.js
//
// The preferences page's read/write proxy to the signing service. Two methods on
// one route:
//   GET   — read the adopter's own flags; prefs_key in the X-Prefs-Key HEADER.
//   PATCH — change them; ref + changes + prefs_key in the request BODY.
//
// SECURITY — prefs_key handling (3d-c condition 4). The prefs_key is a live
// capability: whoever holds it can turn an adopter's displayed name on. It must
// NEVER appear in a URL/query string, because Vercel's platform request logs DO
// record the request path including its query string (the request body and
// arbitrary headers are not logged). So the read takes it in the X-Prefs-Key
// header and the write in the body, and this proxy forwards it the same way — in
// the outgoing header (GET) or body (PATCH), never a query string. This handler
// also logs NOTHING: not the query, not the body, not the key. Do not add logging
// that includes any of them.
//
// FAILS CLOSED (condition 3). The read distinguishes 404 (no such record) from
// 502/503/504 (unreachable / upstream error / timeout) and NEVER substitutes a
// default "all off", so the page can say "unavailable" instead of rendering false
// toggles that could prompt someone to re-enable something already on.
//
// Rate limited by the shared durable limiter (D1, which since 2026-10-22 governs
// the public verification endpoints): these are PUBLIC endpoints that proxy to the
// self-managed B3 signing host, so without a limit our own domain would make that
// host reachable at internet scale.

import { liveness } from "./_lib/liveness.js";
import { clientIp } from "./_lib/rateLimit.js";
import { createDurableRateLimiter } from "./_lib/rateLimitDurable.js";

import { REFERENCE_PATTERN } from "../src/lib/referenceOrder.js";
export { REFERENCE_PATTERN };
const READ_TIMEOUT_MS = 2500;
const WRITE_TIMEOUT_MS = 4000;

const limiter = createDurableRateLimiter({ max: 30, windowMs: 60 * 1000, prefix: "adopter-prefs" });

function serviceConfig() {
  const base = process.env.UPD_SIGNING_SERVICE_URL;
  const token = process.env.UPD_SIGNING_SERVICE_TOKEN;
  return { base: base ? base.replace(/\/+$/, "") : "", token: token || "" };
}

// network vs timeout -> distinct non-200 codes, never a default payload.
function proxyFailure(res, e) {
  const timedOut = e && (e.name === "TimeoutError" || e.name === "AbortError");
  return res.status(timedOut ? 504 : 502).json({
    error: timedOut ? "the preferences service timed out" : "the preferences service is unreachable",
  });
}

async function handleRead(req, res) {
  const ref = req.query && req.query.ref;
  if (typeof ref !== "string" || !REFERENCE_PATTERN.test(ref)) {
    return res.status(400).json({ error: "a valid adoption reference is required" });
  }
  const prefsKey = req.headers["x-prefs-key"];
  if (typeof prefsKey !== "string" || prefsKey === "") {
    return res.status(401).json({ error: "a preferences key is required" });
  }
  // The read sends NO Authorization header: the service refuses the service token
  // on GET /adopter-prefs (prefs_key or steward only), so only `base` is required.
  const { base } = serviceConfig();
  if (!base) return res.status(503).json({ error: "preferences are temporarily unavailable" });

  let r;
  try {
    r = await fetch(`${base}/adopter-prefs/${encodeURIComponent(ref)}`, {
      headers: { "X-Prefs-Key": prefsKey }, // header, never a query string
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
    });
  } catch (e) {
    return proxyFailure(res, e);
  }
  if (r.status === 404) return res.status(404).json({ error: "no preferences record for this reference" });
  if (r.status === 403) return res.status(403).json({ error: "this preferences link is not valid for this reference" });
  if (r.status !== 200) {
    // 503 from the service (store/secret unavailable) or any upstream 5xx -> fail closed.
    return res.status(503).json({ error: "preferences are temporarily unavailable" });
  }
  let body;
  try { body = await r.json(); } catch { return res.status(503).json({ error: "preferences are temporarily unavailable" }); }

  // Lifecycle via the SHARED liveness. The proxy holds only expires (+ flags), so
  // it builds a MINIMAL row rather than widening liveness's ledger-row contract.
  // This yields in-force / lapsed / invalid-expiry; it does NOT see revoked /
  // withdrawn, which live in the public ledger (a b2 decision — not read here).
  const lifecycle = liveness({ expires: body.expires });

  return res.status(200).json({
    reference: ref,
    display: body.display === true,
    remind: body.remind === true,
    updates: body.updates === true,
    hasEmail: body.hasEmail === true,
    expires: body.expires ?? null,
    lifecycle,
  });
}

async function handleWrite(req, res) {
  const b = req.body || {};
  const ref = b.ref;
  if (typeof ref !== "string" || !REFERENCE_PATTERN.test(ref)) {
    return res.status(400).json({ error: "a valid adoption reference is required" });
  }
  const { base, token } = serviceConfig();
  if (!base || !token) return res.status(503).json({ error: "preferences are temporarily unavailable" });

  // Forward only the known preference fields + the prefs_key, all in the BODY
  // (never a query string). The service token authorises de-escalations; the
  // prefs_key authorises escalations (turning display on / setting an email).
  const payload = {};
  for (const k of ["display", "remind", "updates", "email"]) if (b[k] !== undefined) payload[k] = b[k];
  if (typeof b.prefs_key === "string") payload.prefs_key = b.prefs_key;

  let r;
  try {
    r = await fetch(`${base}/adopter-prefs/${encodeURIComponent(ref)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(WRITE_TIMEOUT_MS),
    });
  } catch (e) {
    return proxyFailure(res, e);
  }
  let body = null;
  try { body = await r.json(); } catch { /* some statuses carry no body */ }

  // The response shape is OURS, not the service's: every field is named here, so
  // a field added upstream can never reach the browser by default, and an
  // upstream error message is never relayed verbatim.
  if (r.status >= 200 && r.status < 300) {
    return res.status(r.status).json({
      reference: ref, // the validated local ref, never the upstream body's
      display: body?.display === true,
      remind: body?.remind === true,
      updates: body?.updates === true,
    });
  }
  const message = r.status === 403 ? "this preferences link is not valid for this reference"
    : r.status === 404 ? "no preferences record for this reference"
    : r.status === 400 ? "that change could not be applied"
    : "preferences are temporarily unavailable";
  return res.status(r.status).json({ error: message });
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const method = req.method || "GET";
  if (method !== "GET" && method !== "PATCH") {
    return res.status(405).json({ error: "method not allowed" });
  }
  // Rate limit BEFORE proxying — these public endpoints reach the B3 host.
  const limit = await limiter.check(clientIp(req));
  if (limit.limited) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return res.status(429).json({ error: "too many requests" });
  }
  return method === "GET" ? handleRead(req, res) : handleWrite(req, res);
}
