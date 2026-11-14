// api/adopter-name.js
//
// Live read of ONE opt-in displayed name from the signing service. The name is
// never written to git or a build; it is fetched per request here and rendered
// client-side. This route:
//   - GET only (405 otherwise);
//   - sets Cache-Control: no-store (no CDN or build copy);
//   - validates ?ref against the reference pattern before proxying;
//   - uses a short timeout so a slow signing service never delays the page;
//   - sanitises the name in the route itself (so any consumer gets the cleaned
//     value), and the page sanitises again at render;
//   - FAILS OPEN: any problem (bad ref, unconfigured, 404, timeout, error, or an
//     all-stripped empty name) returns { name: null } with 200, so the page
//     simply shows the commitment -- never an error, never a cached name.

import { sanitizeDisplayName } from "../src/lib/displayName.js";

// Matches the signing service's reference pattern. primedirective-dev has no
// single shared export for this (verify-challenge.js and generate-artifact.js
// each keep their own copy); test/adopter-name-proxy.test.js pins this one to the
// service's contract so they cannot drift.
export const REFERENCE_PATTERN = /^UPD-\d{4}-(\d{4}|T\d{1,15})$/;
const TIMEOUT_MS = 2000;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method && req.method !== "GET") return res.status(405).json({ error: "method not allowed" });

  const ref = req.query && req.query.ref;
  if (typeof ref !== "string" || !REFERENCE_PATTERN.test(ref)) {
    return res.status(200).json({ name: null });
  }

  const base = process.env.UPD_SIGNING_SERVICE_URL;
  const token = process.env.UPD_SIGNING_SERVICE_TOKEN;
  if (!base || !token) return res.status(200).json({ name: null });

  try {
    const r = await fetch(`${base.replace(/\/+$/, "")}/adopter-name/${encodeURIComponent(ref)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (r.status !== 200) return res.status(200).json({ name: null });
    const body = await r.json();
    const name = typeof body.name === "string" ? sanitizeDisplayName(body.name) : "";
    return res.status(200).json({ reference: ref, name: name || null });
  } catch {
    return res.status(200).json({ name: null });
  }
}
