// api/_lib/attestationClient.js — the server-side read of a stored attestation.
//
// The signing service keeps every attestation it signs and serves the latest one
// for a reference at GET /attestation/<reference>, to the service token only
// (upd-signing-service README). The public route api/attestation.js republishes
// it through this client, so the service token never leaves the server: it goes
// into the outbound Authorization header and nowhere else — never into a return
// value or a log line.
//
// Never throws. Inert, like issuance, unless all three UPD_ATTESTATION_* /
// UPD_SIGNING_SERVICE_* variables are set (attestationEnabled is the one switch).

import { attestationEnabled } from "./attestation.js";

const TIMEOUT_MS = 6000;

// Resolves one of:
//   { ok: true,  status: 200, text }       the document, exactly as the service sent it
//   { ok: false, status: 404, reason: "not_found" }   none stored (or the reference was erased)
//   { ok: false, status, reason: "http_<status>" }    any other answer
//   { ok: false, reason: "disabled" | "timeout" | "unreachable" }
export async function fetchStoredAttestation(reference, env = process.env, { fetchImpl = fetch } = {}) {
  if (!attestationEnabled(env)) return { ok: false, reason: "disabled" };
  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + `/attestation/${encodeURIComponent(reference)}`;
  try {
    const res = await fetchImpl(url, {
      method: "GET",
      headers: { Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 200) return { ok: true, status: 200, text: await res.text() };
    if (res.status === 404) return { ok: false, status: 404, reason: "not_found" };
    return { ok: false, status: res.status, reason: `http_${res.status}` };
  } catch (err) {
    return { ok: false, reason: err && err.name === "TimeoutError" ? "timeout" : "unreachable" };
  }
}
