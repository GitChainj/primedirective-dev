// api/adopter-unsubscribe.js
//
// The unsubscribe page's proxy to the signing service (3d-c-c). POST only, with
// the body { ref, unsub_key }. It calls the service's
// POST /adopter-unsubscribe/{ref} with the body { unsub_key }. That service route
// takes no bearer token: the unsub_key, HMAC(secret, "unsub|"+ref), is the
// authority, and it can only unsubscribe that one reference. The service turns
// reminders and updates off and erases the address; the adoption and the name
// display do not change.
//
// SECURITY — the unsub_key travels only in the request body, here and upstream,
// never in a URL, because Vercel's request logs record the path and query
// string. This handler logs NOTHING: not the body, not the key. Do not add
// logging that includes either.
//
// Statuses: 200 { reference, unsubscribed: true }; 403 and 404 pass through
// with a fixed message; a network error is 502, a timeout 504; any other
// upstream status, or a service that is not configured, is 503. Rate limited
// (30 a minute) before proxying, as the preferences proxy is.

import { clientIp } from "./_lib/rateLimit.js";
import { createDurableRateLimiter } from "./_lib/rateLimitDurable.js";
import { REFERENCE_PATTERN } from "../src/lib/referenceOrder.js";

export { REFERENCE_PATTERN };
const TIMEOUT_MS = 4000;

const limiter = createDurableRateLimiter({ max: 30, windowMs: 60 * 1000, prefix: "adopter-unsubscribe" });

const UNAVAILABLE = "unsubscribing is temporarily unavailable";

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "POST") return res.status(405).json({ error: "method not allowed" });

  // Rate limit BEFORE proxying — a public endpoint that reaches the signing host.
  const limit = await limiter.check(clientIp(req));
  if (limit.limited) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return res.status(429).json({ error: "too many requests" });
  }

  const b = req.body || {};
  if (typeof b.ref !== "string" || !REFERENCE_PATTERN.test(b.ref)) {
    return res.status(400).json({ error: "a valid adoption reference is required" });
  }
  if (typeof b.unsub_key !== "string" || b.unsub_key === "") {
    return res.status(400).json({ error: "an unsubscribe key is required" });
  }

  const base = (process.env.UPD_SIGNING_SERVICE_URL || "").replace(/\/+$/, "");
  if (!base) return res.status(503).json({ error: UNAVAILABLE });

  let r;
  try {
    r = await fetch(`${base}/adopter-unsubscribe/${encodeURIComponent(b.ref)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" }, // no Authorization: the key is the authority
      body: JSON.stringify({ unsub_key: b.unsub_key }), // body, never a URL
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const timedOut = e && (e.name === "TimeoutError" || e.name === "AbortError");
    return res.status(timedOut ? 504 : 502).json({
      error: timedOut ? "the unsubscribe service timed out" : "the unsubscribe service is unreachable",
    });
  }

  // The response shape is OURS: an upstream body is never relayed.
  if (r.status === 200) return res.status(200).json({ reference: b.ref, unsubscribed: true });
  if (r.status === 403) return res.status(403).json({ error: "this unsubscribe link is not valid for this reference" });
  if (r.status === 404) return res.status(404).json({ error: "no email preferences are held for this reference" });
  return res.status(503).json({ error: UNAVAILABLE });
}
