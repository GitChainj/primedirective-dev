// api/adopter-unsubscribe.js — the unsubscribe proxy (3d-c-c).
//
// Pins: the unsub_key travels only in the upstream body, never a URL; no
// Authorization header is sent; each upstream status maps as the plan lists;
// the response is our own shape; method and input guards make no upstream call.

import test from "node:test";
import assert from "node:assert";
import handler, { REFERENCE_PATTERN } from "../api/adopter-unsubscribe.js";
import { REFERENCE_PATTERN as PREFS_PATTERN } from "../api/adopter-prefs.js";

const ENV = { UPD_SIGNING_SERVICE_URL: "https://svc/" };
const REF = "UPD-2026-0007";
const KEY = "u".repeat(64);

let ipc = 0;
const ip = () => `10.1.0.${++ipc}`; // a fresh limiter bucket per request

function fakeRes() {
  return {
    statusCode: null, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}
const reqPost = (body = {}, extra = {}) => ({ method: "POST", body, headers: { "x-forwarded-for": ip() }, socket: {}, ...extra });

async function withEnv(env, fn) {
  const save = {};
  for (const k of Object.keys(env)) { save[k] = process.env[k]; process.env[k] = env[k]; }
  try { return await fn(); }
  finally { for (const k of Object.keys(env)) { if (save[k] === undefined) delete process.env[k]; else process.env[k] = save[k]; } }
}

function stubFetch(responder) {
  const calls = [];
  const real = global.fetch;
  global.fetch = async (url, opts = {}) => { calls.push({ url: String(url), opts }); return responder(String(url), opts); };
  return { calls, restore: () => { global.fetch = real; } };
}

test("200: the key goes in the upstream body, never the URL; no Authorization; our own response shape; no-store", async () => {
  const f = stubFetch(() => ({ status: 200, json: async () => ({ reference: "UPD-2026-9999", unsubscribed: true, extra: "x@y.z" }) }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqPost({ ref: REF, unsub_key: KEY }), res);
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.headers["cache-control"], "no-store");
      assert.strictEqual(f.calls.length, 1);
      const c = f.calls[0];
      assert.strictEqual(c.url, "https://svc/adopter-unsubscribe/UPD-2026-0007");
      assert.ok(!c.url.includes(KEY) && !/key=/.test(c.url), "the key is never in the URL");
      assert.strictEqual(c.opts.method, "POST");
      assert.deepStrictEqual(JSON.parse(c.opts.body), { unsub_key: KEY }, "only the key, in the body");
      assert.ok(!Object.keys(c.opts.headers).some((h) => h.toLowerCase() === "authorization"), "no bearer token");
      assert.deepStrictEqual(res.body, { reference: REF, unsubscribed: true });
    });
  } finally { f.restore(); }
});

test("each upstream outcome maps as the plan lists", async () => {
  const cases = [
    { responder: () => ({ status: 403, json: async () => ({ error: "bad key" }) }), expect: 403 },
    { responder: () => ({ status: 404, json: async () => ({ error: "unknown" }) }), expect: 404 },
    { responder: () => ({ status: 400, json: async () => ({ error: "bad ref" }) }), expect: 503 },
    { responder: () => ({ status: 500, json: async () => ({}) }), expect: 503 },
    { responder: () => ({ status: 503, json: async () => ({}) }), expect: 503 },
    { responder: () => { throw Object.assign(new Error("down"), { name: "TypeError" }); }, expect: 502 },
    { responder: () => { throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); }, expect: 504 },
  ];
  for (const { responder, expect } of cases) {
    const f = stubFetch(responder);
    try {
      await withEnv(ENV, async () => {
        const res = fakeRes();
        await handler(reqPost({ ref: REF, unsub_key: KEY }), res);
        assert.strictEqual(res.statusCode, expect, `expected ${expect}`);
        assert.ok(!("unsubscribed" in res.body), "a failure never claims success");
        assert.ok(!JSON.stringify(res.body).includes("bad"), "an upstream message is never relayed");
      });
    } finally { f.restore(); }
  }
});

test("bad ref or missing key -> 400; unconfigured -> 503; other methods -> 405; none calls upstream", async () => {
  const f = stubFetch(() => ({ status: 200, json: async () => ({}) }));
  try {
    await withEnv(ENV, async () => {
      for (const body of [{ ref: "nope", unsub_key: KEY }, { unsub_key: KEY }, { ref: REF }, { ref: REF, unsub_key: "" }]) {
        const res = fakeRes(); await handler(reqPost(body), res); assert.strictEqual(res.statusCode, 400, JSON.stringify(body));
      }
      for (const m of ["GET", "PATCH", "DELETE", "PUT"]) {
        const res = fakeRes(); await handler(reqPost({ ref: REF, unsub_key: KEY }, { method: m }), res); assert.strictEqual(res.statusCode, 405, m);
      }
    });
    await withEnv({ UPD_SIGNING_SERVICE_URL: "" }, async () => {
      const res = fakeRes(); await handler(reqPost({ ref: REF, unsub_key: KEY }), res); assert.strictEqual(res.statusCode, 503);
    });
    assert.strictEqual(f.calls.length, 0, "no upstream call on a client or config error");
  } finally { f.restore(); }
});

test("rate limited: the 31st request in a minute from one address gets 429 with Retry-After", async () => {
  const f = stubFetch(() => ({ status: 200, json: async () => ({}) }));
  try {
    await withEnv(ENV, async () => {
      const same = { "x-forwarded-for": "10.1.255.1" };
      let res;
      for (let i = 0; i < 31; i++) {
        res = fakeRes();
        await handler({ method: "POST", body: { ref: REF, unsub_key: KEY }, headers: same, socket: {} }, res);
      }
      assert.strictEqual(res.statusCode, 429);
      assert.ok(Number(res.headers["retry-after"]) > 0);
      assert.strictEqual(f.calls.length, 30, "the limited request never reaches the service");
    });
  } finally { f.restore(); }
});

test("the unsubscribe and preferences proxies share one reference pattern", () => {
  assert.strictEqual(REFERENCE_PATTERN.source, PREFS_PATTERN.source);
  assert.strictEqual(REFERENCE_PATTERN.flags, PREFS_PATTERN.flags);
});
