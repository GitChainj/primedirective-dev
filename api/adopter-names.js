// api/adopter-names.js
//
// Live read of ALL opt-in displayed names from the signing service, for the
// ledger page (one call per load). Same guarantees as api/adopter-name.js: GET
// only (405 otherwise), no-store, a short timeout, names sanitised in the route,
// and FAIL OPEN -- any problem returns [] with 200, so the ledger shows
// commitments only, never an error, never a cached name.

import { sanitizeDisplayName } from "../src/lib/displayName.js";

const TIMEOUT_MS = 3000;

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method && req.method !== "GET") return res.status(405).json({ error: "method not allowed" });

  const base = process.env.UPD_SIGNING_SERVICE_URL;
  const token = process.env.UPD_SIGNING_SERVICE_TOKEN;
  if (!base || !token) return res.status(200).json([]);

  try {
    const r = await fetch(`${base.replace(/\/+$/, "")}/adopter-names`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (r.status !== 200) return res.status(200).json([]);
    const body = await r.json();
    const list = Array.isArray(body)
      ? body
          .filter((x) => x && typeof x.reference === "string" && typeof x.name === "string")
          .map((x) => ({ reference: x.reference, name: sanitizeDisplayName(x.name) }))
          .filter((x) => x.name !== "")
      : [];
    return res.status(200).json(list);
  } catch {
    return res.status(200).json([]);
  }
}
