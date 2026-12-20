// GET /attestation/<reference> — the public home of a signed attestation
// (api/attestation.js), and the server-side client it fetches through
// (api/_lib/attestationClient.js). Fakes first, then one end-to-end run against a
// real signing service: issue → read back byte for byte → erase → 404.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { makeAttestationHandler, NOT_FOUND_MESSAGE, UNAVAILABLE_MESSAGE } from "../api/attestation.js";
import { fetchStoredAttestation } from "../api/_lib/attestationClient.js";
import { createRateLimiter } from "../api/_lib/rateLimit.js";
import { issueAttestation } from "../api/_lib/attestation.js";
import { commitAdopterName } from "../src/lib/adopterCommitment.js";
import { haveService, makeWorld, startService, seedForFixedReferences, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const REPO = path.resolve(import.meta.dirname, "..");
const REF = "UPD-2026-0042";
const TOKEN = "svc-token-that-must-never-leak-0000000000";
const ON = { UPD_ATTESTATION_ENABLED: "1", UPD_SIGNING_SERVICE_URL: "https://signer.invalid/", UPD_SIGNING_SERVICE_TOKEN: TOKEN };
// Key order and spacing that JSON.stringify would not reproduce, so a test can
// tell pass-through from re-serialisation.
const DOC_TEXT = `{"signature":"c2ln","reference":"${REF}",  "status":"adopted"}`;

function fakeRes() {
  return {
    statusCode: null, body: undefined, sentText: undefined, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
    send(t) { this.sentText = t; return this; },
  };
}
const req = (reference, method = "GET") => ({ method, headers: {}, socket: { remoteAddress: "127.0.0.1" }, query: reference === undefined ? {} : { reference } });
const roomy = () => createRateLimiter({ max: 1000, windowMs: 60_000 });

function handlerWith(result) {
  const calls = [];
  const handler = makeAttestationHandler({
    fetchStored: async (ref) => { calls.push(ref); return typeof result === "function" ? result(ref) : result; },
    limiter: roomy(),
  });
  return { handler, calls };
}
async function call(handler, r) {
  const res = fakeRes();
  await handler(r, res);
  return res;
}

// ── The route ──

test("[route] 200 serves the service's bytes unchanged, as JSON, uncached, to any origin", async () => {
  const { handler, calls } = handlerWith({ ok: true, status: 200, text: DOC_TEXT });
  const res = await call(handler, req(REF));
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.sentText, DOC_TEXT, "byte for byte, not re-serialised");
  assert.strictEqual(res.headers["Content-Type"], "application/json; charset=utf-8");
  assert.strictEqual(res.headers["Cache-Control"], "no-store");
  assert.strictEqual(res.headers["Access-Control-Allow-Origin"], "*");
  assert.deepStrictEqual(calls, [REF]);
});

test("[route] HEAD answers 200 with no body", async () => {
  const { handler } = handlerWith({ ok: true, status: 200, text: DOC_TEXT });
  const res = await call(handler, req(REF, "HEAD"));
  assert.strictEqual(res.statusCode, 200);
  assert.strictEqual(res.sentText, "");
});

test("[route] the service's 404 (never issued, or erased) is a 404", async () => {
  const { handler } = handlerWith({ ok: false, status: 404, reason: "not_found" });
  const res = await call(handler, req(REF));
  assert.strictEqual(res.statusCode, 404);
  assert.deepStrictEqual(res.body, { error: NOT_FOUND_MESSAGE });
  assert.strictEqual(res.headers["Cache-Control"], "no-store", "an erasure is never cached away");
});

test("[route] a malformed reference is a 400 and the service is not asked", async () => {
  for (const bad of [undefined, "", "UPD-26-0001", "UPD-2026-001", "upd-2026-0001", "UPD-2026-0001/../x", "UPD-2026-0001 "]) {
    const { handler, calls } = handlerWith({ ok: true, status: 200, text: DOC_TEXT });
    const res = await call(handler, req(bad));
    assert.strictEqual(res.statusCode, 400, JSON.stringify(bad));
    assert.strictEqual(calls.length, 0, `${JSON.stringify(bad)} must not reach the service`);
  }
  // The widened forms are references.
  for (const good of ["UPD-2026-10000", "UPD-2026-T8101"]) {
    const { handler } = handlerWith({ ok: true, status: 200, text: DOC_TEXT.replace(REF, good) });
    assert.strictEqual((await call(handler, req(good))).statusCode, 200, good);
  }
});

test("[route] switched off, unreachable, timed out, refused or failing: 503, with nothing of the service in the body", async () => {
  for (const result of [
    { ok: false, reason: "disabled" },
    { ok: false, reason: "unreachable" },
    { ok: false, reason: "timeout" },
    { ok: false, status: 401, reason: "http_401" },
    { ok: false, status: 500, reason: "http_500" },
  ]) {
    const { handler } = handlerWith(result);
    const res = await call(handler, req(REF));
    assert.strictEqual(res.statusCode, 503, JSON.stringify(result));
    assert.deepStrictEqual(res.body, { error: UNAVAILABLE_MESSAGE });
  }
});

test("[route] a document that is not JSON, or not this reference's, is never served", async () => {
  for (const text of ["not json", "null", "[]", `{"reference":"UPD-2026-0043"}`, `{"no":"reference"}`]) {
    const { handler } = handlerWith({ ok: true, status: 200, text });
    const res = await call(handler, req(REF));
    assert.strictEqual(res.statusCode, 503, text);
    assert.strictEqual(res.sentText, undefined);
  }
});

test("[route] only GET and HEAD", async () => {
  for (const method of ["POST", "PUT", "DELETE", "PATCH"]) {
    const { handler, calls } = handlerWith({ ok: true, status: 200, text: DOC_TEXT });
    const res = await call(handler, req(REF, method));
    assert.strictEqual(res.statusCode, 405, method);
    assert.strictEqual(res.headers.Allow, "GET, HEAD");
    assert.strictEqual(calls.length, 0);
  }
});

test("[route] a single source is rate-limited", async () => {
  const handler = makeAttestationHandler({
    fetchStored: async () => ({ ok: true, status: 200, text: DOC_TEXT }),
    limiter: createRateLimiter({ max: 2, windowMs: 60_000 }),
  });
  assert.strictEqual((await call(handler, req(REF))).statusCode, 200);
  assert.strictEqual((await call(handler, req(REF))).statusCode, 200);
  const third = await call(handler, req(REF));
  assert.strictEqual(third.statusCode, 429);
  assert.ok(Number(third.headers["Retry-After"]) >= 1);
});

test("[route] vercel.json sends /attestation/<reference> to the function", () => {
  const vercel = JSON.parse(fs.readFileSync(path.join(REPO, "vercel.json"), "utf8"));
  const rule = vercel.rewrites.find((r) => r.source === "/attestation/:reference");
  assert.deepStrictEqual(rule, { source: "/attestation/:reference", destination: "/api/attestation?reference=:reference" });
});

// ── The client ──

test("[client] switched off: no request is made", async () => {
  let called = false;
  const r = await fetchStoredAttestation(REF, { ...ON, UPD_ATTESTATION_ENABLED: undefined }, { fetchImpl: async () => { called = true; } });
  assert.deepStrictEqual(r, { ok: false, reason: "disabled" });
  assert.strictEqual(called, false);
});

test("[client] asks the service's own route with the service token, and the token goes nowhere else", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => { seen.push({ url, init }); return new Response(DOC_TEXT, { status: 200 }); };
  const r = await fetchStoredAttestation(REF, ON, { fetchImpl });
  assert.deepStrictEqual(r, { ok: true, status: 200, text: DOC_TEXT });
  assert.strictEqual(seen.length, 1);
  assert.strictEqual(seen[0].url, `https://signer.invalid/attestation/${REF}`, "trailing slash on the base URL is tolerated");
  assert.strictEqual(seen[0].init.method, "GET");
  assert.strictEqual(seen[0].init.headers.Authorization, `Bearer ${TOKEN}`);
  assert.ok(!JSON.stringify(r).includes(TOKEN));
});

test("[client] maps the service's answers; never throws; the token is in no result", async () => {
  const at = (status) => async () => new Response("{}", { status });
  assert.deepStrictEqual(await fetchStoredAttestation(REF, ON, { fetchImpl: at(404) }), { ok: false, status: 404, reason: "not_found" });
  assert.deepStrictEqual(await fetchStoredAttestation(REF, ON, { fetchImpl: at(401) }), { ok: false, status: 401, reason: "http_401" });
  assert.deepStrictEqual(await fetchStoredAttestation(REF, ON, { fetchImpl: at(500) }), { ok: false, status: 500, reason: "http_500" });
  const down = await fetchStoredAttestation(REF, ON, { fetchImpl: async () => { throw new TypeError(`fetch failed ${TOKEN}`); } });
  assert.deepStrictEqual(down, { ok: false, reason: "unreachable" });
  const slow = await fetchStoredAttestation(REF, ON, { fetchImpl: async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); } });
  assert.deepStrictEqual(slow, { ok: false, reason: "timeout" });
});

// ── End to end ──

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;

test("[real service] issued → served byte for byte; erased → 404", { skip }, async (t) => {
  const world = makeWorld();
  // Erasure is the salt store's route, so the service needs its key even though
  // this adoption has no salt record (an attested reference is still erasable).
  const keyPath = path.join(world.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  world.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(world);
  t.after(async () => { await service.stop(); world.cleanup(); });
  await seedForFixedReferences(service);
  const env = { UPD_ATTESTATION_ENABLED: "1", UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };
  const handler = makeAttestationHandler({ fetchStored: (ref) => fetchStoredAttestation(ref, env), limiter: roomy() });

  const reference = "UPD-2026-8301";
  assert.strictEqual((await call(handler, req(reference))).statusCode, 404, "nothing before issuance");

  const issued = await issueAttestation({
    reference,
    adopterCommitment: await commitAdopterName("Route Test Adopter", Buffer.alloc(16, 0x3c)),
    adoptionDate: "2026-10-01",
    adoptionPath: "person",
    identityClass: "public_name",
  }, env);
  assert.ok(issued.ok, `issuance failed: ${issued.reason} ${issued.detail || ""}`);

  const served = await call(handler, req(reference));
  assert.strictEqual(served.statusCode, 200);
  assert.deepStrictEqual(JSON.parse(served.sentText), issued.attestation, "the document the adopter was issued");
  const direct = await fetch(`${service.origin}/attestation/${reference}`, { headers: { Authorization: `Bearer ${SERVICE_TOKEN}` } });
  assert.strictEqual(served.sentText, await direct.text(), "byte for byte as the service serves it");
  assert.ok(!served.sentText.includes(SERVICE_TOKEN));

  const erased = await fetch(`${service.origin}/adopter-salt/${reference}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ reason: "erasure_request" }),
  });
  assert.strictEqual(erased.status, 200, `erase: ${await erased.text()}`);

  const after = await call(handler, req(reference));
  assert.strictEqual(after.statusCode, 404, "an erased reference serves nothing");
  assert.deepStrictEqual(after.body, { error: NOT_FOUND_MESSAGE });
});
