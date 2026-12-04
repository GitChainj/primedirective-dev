// api/attestation.js — the public home of a signed attestation.
//
//   GET /attestation/<reference>   (vercel.json rewrites it to ?reference=)
//     200  the latest signed attestation for the reference, byte for byte as the
//          signing service stored and served it
//     404  none: never issued, or the reference has been erased (the service
//          keeps only a tombstone for an erased reference and serves nothing)
//     400  not an adoption reference — the service is not asked
//     503  the signing service could not answer (or attestation is switched off)
//
// The document is fetched server-side (api/_lib/attestationClient.js), so the
// service token stays on the server. What this publishes is what the ledger
// already publishes: an ordinary AI's name, which is on its public issue, or a
// salted commitment for every erasable record. A REVOKED attestation is still
// served as signed; a verifier learns it is revoked from the revocation list the
// document names, which is how revocation works.
//
// No caching (no-store), so an erasure takes effect at once. Open to any origin:
// a verifier may be anywhere.

import { REFERENCE_PATTERN } from "../src/lib/referenceOrder.js";
import { createRateLimiter, clientIp } from "./_lib/rateLimit.js";
import { fetchStoredAttestation } from "./_lib/attestationClient.js";

// A verifier needs a handful of reads; this blunts scraping and probing.
const limiter = createRateLimiter({ max: 30, windowMs: 60 * 1000 });

export const NOT_FOUND_MESSAGE = "No signed attestation is available for this reference.";
export const UNAVAILABLE_MESSAGE = "Attestations cannot be fetched right now. Please try again later.";

// deps (tests only): fetchStored(reference) → the attestationClient result; limiter.
export function makeAttestationHandler(deps = {}) {
  const fetchStored = deps.fetchStored || ((reference) => fetchStoredAttestation(reference));
  const limit = deps.limiter || limiter;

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

    const reference = String((req.query && req.query.reference) || "");
    if (!REFERENCE_PATTERN.test(reference)) {
      return res.status(400).json({ error: "reference must be an adoption reference (UPD-YYYY-NNNN)" });
    }

    const got = await fetchStored(reference);
    if (got && got.ok) {
      // Served only if it is what it claims to be: JSON, for this reference.
      let doc = null;
      try { doc = JSON.parse(got.text); } catch { /* falls through to 503 */ }
      if (!doc || typeof doc !== "object" || doc.reference !== reference) {
        console.error(`Attestation for ${reference} not served: the service returned a document that is not this reference's.`);
        return res.status(503).json({ error: UNAVAILABLE_MESSAGE });
      }
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      return res.status(200).send(req.method === "HEAD" ? "" : got.text);
    }
    if (got && got.status === 404) {
      return res.status(404).json({ error: NOT_FOUND_MESSAGE });
    }
    console.error(`Attestation for ${reference} not served:`, got && got.reason);
    return res.status(503).json({ error: UNAVAILABLE_MESSAGE });
  };
}

export default makeAttestationHandler();
