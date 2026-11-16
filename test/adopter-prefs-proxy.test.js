// api/adopter-prefs.js — the preferences read/write proxy.
//
// Pins: prefs_key only ever travels in a header (GET) or body (PATCH), NEVER a URL;
// the read FAILS CLOSED (404 distinct from 502/503/504, never a default payload);
// lifecycle comes from the shared liveness; no-store; method guards.

import test from "node:test";
import assert from "node:assert";
import handler, { REFERENCE_PATTERN } from "../api/adopter-prefs.js";
import { REFERENCE_PATTERN as NAME_PATTERN } from "../api/adopter-name.js";

const ENV = { UPD_SIGNING_SERVICE_URL: "https://svc", UPD_SIGNING_SERVICE_TOKEN: "svc-token" };
const REF = "UPD-2026-0007";
const KEY = "a".repeat(64);

let ipc = 0;
const ip = () => `10.0.0.${++ipc}`; // a fresh limiter bucket per request

function fakeRes() {
  return {
    statusCode: null, headers: {}, body: null,
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}
const reqGet = (query = {}, headers = {}) => ({ method: "GET", query, headers: { "x-forwarded-for": ip(), ...headers }, socket: {} });
const reqPatch = (body = {}, headers = {}) => ({ method: "PATCH", body, headers: { "x-forwarded-for": ip(), ...headers }, socket: {} });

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
const ssOk = (overrides = {}) => ({ status: 200, json: async () => ({ display: false, remind: false, updates: false, hasEmail: false, expires: null, ...overrides }) });

test("GET: proxies with prefs_key in the X-Prefs-Key header (never a URL), no-store, returns flags + lifecycle", async () => {
  const f = stubFetch(() => ssOk({ display: true, hasEmail: true, expires: "2099-01-01" }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqGet({ ref: REF }, { "x-prefs-key": KEY }), res);
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.headers["cache-control"], "no-store");
      assert.strictEqual(f.calls.length, 1);
      assert.match(f.calls[0].url, /\/adopter-prefs\/UPD-2026-0007$/);
      assert.ok(!f.calls[0].url.includes(KEY) && !/key=/.test(f.calls[0].url), "prefs_key never in the URL");
      assert.strictEqual(f.calls[0].opts.headers["X-Prefs-Key"], KEY, "prefs_key in the header");
      assert.deepStrictEqual(res.body, {
        reference: REF, display: true, remind: false, updates: false, hasEmail: true,
        expires: "2099-01-01", lifecycle: { live: true, reason: null },
      });
    });
  } finally { f.restore(); }
});

test("GET: lifecycle is derived by the shared liveness — a past expiry reads as lapsed", async () => {
  const f = stubFetch(() => ssOk({ expires: "2020-01-01" }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqGet({ ref: REF }, { "x-prefs-key": KEY }), res);
      assert.strictEqual(res.body.lifecycle.live, false);
      assert.match(res.body.lifecycle.reason, /lapsed/);
    });
  } finally { f.restore(); }
});

test("GET fails CLOSED: upstream 5xx -> 503, network error -> 502, timeout -> 504; never a default flag payload", async () => {
  const cases = [
    { responder: () => ({ status: 500, json: async () => ({}) }), expect: 503 },
    { responder: () => { throw Object.assign(new Error("down"), { name: "TypeError" }); }, expect: 502 },
    { responder: () => { throw Object.assign(new Error("timeout"), { name: "TimeoutError" }); }, expect: 504 },
  ];
  for (const { responder, expect } of cases) {
    const f = stubFetch(responder);
    try {
      await withEnv(ENV, async () => {
        const res = fakeRes();
        await handler(reqGet({ ref: REF }, { "x-prefs-key": KEY }), res);
        assert.strictEqual(res.statusCode, expect, `expected ${expect}`);
        assert.ok(!("display" in res.body), "no default flags in a failure body");
      });
    } finally { f.restore(); }
  }
});

test("GET: a service 404 stays 404 (no such record), distinct from the unavailable codes; a 403 stays 403", async () => {
  for (const [status, expect] of [[404, 404], [403, 403]]) {
    const f = stubFetch(() => ({ status, json: async () => ({ error: "x" }) }));
    try {
      await withEnv(ENV, async () => {
        const res = fakeRes();
        await handler(reqGet({ ref: REF }, { "x-prefs-key": KEY }), res);
        assert.strictEqual(res.statusCode, expect);
        assert.ok(!("display" in res.body));
      });
    } finally { f.restore(); }
  }
});

test("GET: bad ref -> 400, missing key -> 401, unconfigured -> 503, and none makes an upstream call", async () => {
  const f = stubFetch(() => ssOk());
  try {
    await withEnv(ENV, async () => {
      let res = fakeRes(); await handler(reqGet({ ref: "nope" }, { "x-prefs-key": KEY }), res); assert.strictEqual(res.statusCode, 400);
      res = fakeRes(); await handler(reqGet({ ref: REF }, {}), res); assert.strictEqual(res.statusCode, 401);
    });
    await withEnv({ UPD_SIGNING_SERVICE_URL: "", UPD_SIGNING_SERVICE_TOKEN: "" }, async () => {
      const res = fakeRes(); await handler(reqGet({ ref: REF }, { "x-prefs-key": KEY }), res); assert.strictEqual(res.statusCode, 503);
    });
    assert.strictEqual(f.calls.length, 0, "no upstream call on a client/config error");
  } finally { f.restore(); }
});

test("PATCH: forwards with the service token and prefs_key in the BODY (never a URL), returns the service status", async () => {
  const f = stubFetch(() => ({ status: 200, json: async () => ({ reference: REF, display: true, remind: false, updates: false }) }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqPatch({ ref: REF, display: true, prefs_key: KEY }), res);
      assert.strictEqual(res.statusCode, 200, JSON.stringify(res.body));
      assert.strictEqual(res.headers["cache-control"], "no-store");
      const c = f.calls[0];
      assert.strictEqual(c.opts.method, "PATCH");
      assert.match(c.url, /\/adopter-prefs\/UPD-2026-0007$/);
      assert.ok(!c.url.includes(KEY) && !/key=/.test(c.url), "prefs_key never in the URL");
      assert.strictEqual(c.opts.headers.Authorization, "Bearer svc-token");
      const sentBody = JSON.parse(c.opts.body);
      assert.strictEqual(sentBody.prefs_key, KEY, "prefs_key in the body");
      assert.strictEqual(sentBody.display, true);
      assert.deepStrictEqual(res.body, { reference: REF, display: true, remind: false, updates: false });
    });
  } finally { f.restore(); }
});

test("PATCH: the proxy response is OUR shape only — an upstream extra field never reaches the browser, and reference is the local ref", async () => {
  const f = stubFetch(() => ({ status: 200, json: async () => ({ reference: "UPD-2026-9999", display: true, remind: false, updates: true, email: "x@y.z", secret: "nope" }) }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqPatch({ ref: REF, display: true, prefs_key: KEY }), res);
      assert.strictEqual(res.statusCode, 200);
      assert.deepStrictEqual(Object.keys(res.body).sort(), ["display", "reference", "remind", "updates"]);
      assert.strictEqual(res.body.reference, REF, "reference is the validated local ref, not the upstream body's");
      const serialized = JSON.stringify(res.body);
      assert.ok(!serialized.includes("x@y.z") && !serialized.includes("nope") && !serialized.includes("UPD-2026-9999"),
        "no upstream extra value (email, secret, or upstream reference) appears anywhere in the response");
    });
  } finally { f.restore(); }
});

test("PATCH: a service 403 (escalation without a valid key) is passed through as 403", async () => {
  const f = stubFetch(() => ({ status: 403, json: async () => ({ error: "turning an option on requires the adopter prefs_key" }) }));
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await handler(reqPatch({ ref: REF, display: true }), res);
      assert.strictEqual(res.statusCode, 403);
    });
  } finally { f.restore(); }
});

test("non-GET/PATCH methods are 405", async () => {
  await withEnv(ENV, async () => {
    for (const m of ["POST", "DELETE", "PUT"]) {
      const res = fakeRes();
      await handler({ method: m, headers: { "x-forwarded-for": ip() }, socket: {} }, res);
      assert.strictEqual(res.statusCode, 405, m);
    }
  });
});

test("the two adopter proxies share one reference pattern", () => {
  // Real cross-source comparison: adopter-name.js and adopter-prefs.js each keep
  // their own copy, so pin them to each other (not to a literal of themselves).
  assert.strictEqual(REFERENCE_PATTERN.source, NAME_PATTERN.source);
  assert.strictEqual(REFERENCE_PATTERN.flags, NAME_PATTERN.flags);
});
