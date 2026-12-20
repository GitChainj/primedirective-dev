// /revocations.json and /attestations.log on the attestation host — the
// signing service's two public lists, republished byte for byte (28-3). Fakes
// first, then one run against a real signing service.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import {
  fetchServicePublic, makeServicePublicHandler, isRevocationList, isLogText, UNAVAILABLE_MESSAGE,
} from "../api/_lib/servicePublic.js";
import { REVOCATIONS } from "../api/revocations.js";
import { ATTESTATIONS_LOG } from "../api/attestations-log.js";
import { createRateLimiter } from "../api/_lib/rateLimit.js";
import { issueAttestation } from "../api/_lib/attestation.js";
import { commitAdopterName } from "../src/lib/adopterCommitment.js";
import { haveService, makeWorld, startService, seedForFixedReferences, SERVICE_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const REPO = path.resolve(import.meta.dirname, "..");
// Spacing JSON.stringify would not reproduce, so pass-through is observable.
const LIST_TEXT = `{"schema":"https://primedirective.dev/schemas/ai-conscience/revocations/v1",  "entries":[]}`;
const LOG_TEXT = `{"seq":1,"prev":"00"}\n{"seq":2,"prev":"ab"}\n`;

function fakeRes() {
  return {
    statusCode: null, body: undefined, sentText: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(t) { this.sentText = t; return this; },
  };
}
const req = (method = "GET") => ({ method, headers: {}, socket: { remoteAddress: "127.0.0.1" } });
const roomy = () => createRateLimiter({ max: 1000, windowMs: 60_000 });
async function call(handler, method) {
  const res = fakeRes();
  await handler(req(method), res);
  return res;
}
const handlerFor = (spec, result, limiter = roomy()) =>
  makeServicePublicHandler(spec, { fetchText: async () => result, limiter });

for (const [spec, text] of [[REVOCATIONS, LIST_TEXT], [ATTESTATIONS_LOG, LOG_TEXT]]) {
  test(`[${spec.label}] 200 passes the service's bytes through, uncached, to any origin`, async () => {
    const res = await call(handlerFor(spec, { ok: true, text }));
    assert.strictEqual(res.statusCode, 200);
    assert.strictEqual(res.sentText, text, "byte for byte");
    assert.strictEqual(res.headers["Content-Type"], spec.contentType);
    assert.strictEqual(res.headers["Cache-Control"], "no-store");
    assert.strictEqual(res.headers["Access-Control-Allow-Origin"], "*", "the verify page fetches it from the browser");
    const head = await call(handlerFor(spec, { ok: true, text }), "HEAD");
    assert.strictEqual(head.statusCode, 200);
    assert.strictEqual(head.sentText, "");
  });

  test(`[${spec.label}] unreachable, unconfigured or failing: 503, nothing of the service in the body`, async () => {
    for (const result of [{ ok: false, reason: "not_configured" }, { ok: false, reason: "unreachable" }, { ok: false, reason: "timeout" }, { ok: false, reason: "http_500" }]) {
      const res = await call(handlerFor(spec, result));
      assert.strictEqual(res.statusCode, 503, JSON.stringify(result));
      assert.deepStrictEqual(res.body, { error: UNAVAILABLE_MESSAGE });
    }
  });

  test(`[${spec.label}] only GET and HEAD; a single source is rate-limited`, async () => {
    for (const method of ["POST", "PUT", "DELETE"]) {
      const res = await call(handlerFor(spec, { ok: true, text }), method);
      assert.strictEqual(res.statusCode, 405);
      assert.strictEqual(res.headers.Allow, "GET, HEAD");
    }
    const tight = handlerFor(spec, { ok: true, text }, createRateLimiter({ max: 1, windowMs: 60_000 }));
    assert.strictEqual((await call(tight)).statusCode, 200);
    assert.strictEqual((await call(tight)).statusCode, 429);
  });
}

test("[Revocation list] anything that is not a list object with entries is never served", async () => {
  for (const text of ["", "not json", "null", "[]", `{"schema":"x"}`, `{"entries":{}}`]) {
    assert.strictEqual(isRevocationList(text), false, text);
    assert.strictEqual((await call(handlerFor(REVOCATIONS, { ok: true, text }))).statusCode, 503, text);
  }
  assert.strictEqual(isRevocationList(LIST_TEXT), true);
});

test("[Transparency log] an empty log is served; a line that is not JSON is not", async () => {
  assert.strictEqual(isLogText(""), true, "no attestations yet");
  assert.strictEqual(isLogText(LOG_TEXT), true);
  assert.strictEqual(isLogText(`{"seq":1}\nnot json\n`), false);
  assert.strictEqual((await call(handlerFor(ATTESTATIONS_LOG, { ok: true, text: "" }))).statusCode, 200);
  assert.strictEqual((await call(handlerFor(ATTESTATIONS_LOG, { ok: true, text: "{oops" }))).statusCode, 503);
});

test("[client] asks the service's public route with no token, and never throws", async () => {
  const seen = [];
  const env = { UPD_SIGNING_SERVICE_URL: "https://signer.invalid/", UPD_SIGNING_SERVICE_TOKEN: "must-not-be-sent" };
  const r = await fetchServicePublic("/revocations.json", env, {
    fetchImpl: async (url, init) => { seen.push({ url, init }); return new Response(LIST_TEXT, { status: 200 }); },
  });
  assert.deepStrictEqual(r, { ok: true, text: LIST_TEXT });
  assert.strictEqual(seen[0].url, "https://signer.invalid/revocations.json");
  assert.strictEqual(seen[0].init.headers, undefined, "no Authorization header on a public read");
  assert.deepStrictEqual(await fetchServicePublic("/x", {}), { ok: false, reason: "not_configured" });
  assert.deepStrictEqual(await fetchServicePublic("/x", env, { fetchImpl: async () => new Response("", { status: 502 }) }), { ok: false, reason: "http_502" });
  assert.deepStrictEqual(await fetchServicePublic("/x", env, { fetchImpl: async () => { throw new TypeError("down"); } }), { ok: false, reason: "unreachable" });
});

test("[vercel.json] both names every attestation uses are routed to their functions", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(REPO, "vercel.json"), "utf8"));
  const rule = (source) => vercel.rewrites.find((r) => r.source === source);
  assert.deepStrictEqual(rule("/revocations.json"), { source: "/revocations.json", destination: "/api/revocations" });
  assert.deepStrictEqual(rule("/attestations.log"), { source: "/attestations.log", destination: "/api/attestations-log" });
  // No static file shadows either route.
  assert.ok(!fs.existsSync(path.join(REPO, "public", "revocations.json")));
  assert.ok(!fs.existsSync(path.join(REPO, "public", "attestations.log")));
});

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;

test("[real service] both lists are served byte for byte, and the log records an issued attestation", { skip }, async (t) => {
  const world = makeWorld();
  const service = await startService(world);
  t.after(async () => { await service.stop(); world.cleanup(); });
  await seedForFixedReferences(service);
  const env = { UPD_ATTESTATION_ENABLED: "1", UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };

  const issued = await issueAttestation({
    reference: "UPD-2026-8401",
    adopterCommitment: await commitAdopterName("Public Lists Test", Buffer.alloc(16, 0x4d)),
    adoptionDate: "2026-10-01", adoptionPath: "person", identityClass: "public_name",
  }, env);
  assert.ok(issued.ok, `issuance failed: ${issued.reason} ${issued.detail || ""}`);

  for (const spec of [REVOCATIONS, ATTESTATIONS_LOG]) {
    const handler = makeServicePublicHandler(spec, { fetchText: () => fetchServicePublic(spec.servicePath, env), limiter: roomy() });
    const res = await call(handler);
    assert.strictEqual(res.statusCode, 200, spec.label);
    const direct = await (await fetch(`${service.origin}${spec.servicePath}`)).text();
    assert.strictEqual(res.sentText, direct, `${spec.label}: byte for byte as the service serves it`);
    if (spec === ATTESTATIONS_LOG) assert.match(res.sentText, /UPD-2026-8401/, "the issued attestation is in the log");
  }
});
