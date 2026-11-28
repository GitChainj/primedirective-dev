// api/_lib/referenceClient.js — client for the signing service's reference
// allocator (upd-signing-service POST /reference).
//
// Every adoption reference is taken from the signing service: one counter per
// year, under the service's writer lock, durable before it answers. This client
// mirrors saltStoreClient.js: the same URL/token env vars, the same 6s timeout,
// and the same never-throw contract. Anything but a well-formed 201 is a refusal,
// and the caller publishes nothing.
//
// `floor` is the site's own count of the year's adoptions. It is sent ONLY when
// that count is known: when the count is unknown the field is left out of the
// request entirely — never 0 as a substitute, which the service would read as
// "no adoptions this year".

import { REFERENCE_PATTERN, parseReference } from "../../src/lib/referenceOrder.js";

const TIMEOUT_MS = 6000;

// Returns { ok: true, status: 201, reference } or { ok: false, status, reason,
// detail? } with reason one of "not_configured" | "timeout" | "network" |
// `http_<status>` | "malformed". `detail` carries the service's own error text
// on a refusal ("not seeded", "floor too far above the counter"). Never throws.
export async function allocateReference({ year, floor }, env = process.env) {
  if (!(env.UPD_SIGNING_SERVICE_URL && env.UPD_SIGNING_SERVICE_TOKEN)) {
    return { ok: false, status: 0, reason: "not_configured" };
  }
  const body = { year };
  if (Number.isSafeInteger(floor) && floor >= 0) body.floor = floor;

  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + "/reference";
  let res;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, status: 0, reason: timedOut ? "timeout" : "network" };
  }
  let json = null;
  try { json = await res.json(); } catch { /* body optional on a refusal */ }
  if (res.status !== 201) {
    const out = { ok: false, status: res.status, reason: `http_${res.status}` };
    if (json && typeof json.error === "string") out.detail = json.error;
    return out;
  }
  // A 201 must carry a reference of the right shape, for the year asked for.
  const reference = json && json.reference;
  const parsed = typeof reference === "string" && REFERENCE_PATTERN.test(reference) ? parseReference(reference) : null;
  if (!parsed || parsed.t || parsed.year !== year) return { ok: false, status: 201, reason: "malformed" };
  return { ok: true, status: 201, reference };
}
