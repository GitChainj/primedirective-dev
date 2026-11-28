// The two name-proxy routes: no-store, ?ref validation, service-token proxying,
// and FAIL OPEN (null / []) on every error path so a page is never broken by a
// slow or unreachable signing service.

import test from "node:test";
import assert from "node:assert";
import nameHandler, { REFERENCE_PATTERN } from "../api/adopter-name.js";
import namesHandler from "../api/adopter-names.js";
import { REFERENCE_PATTERN as SHARED_REFERENCE_PATTERN } from "../src/lib/referenceOrder.js";

function fakeRes() {
  return {
    statusCode: null, headers: {}, body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

const ENV = { UPD_SIGNING_SERVICE_URL: "https://svc", UPD_SIGNING_SERVICE_TOKEN: "tok" };

async function withEnv(env, fn) {
  const save = {};
  for (const k of Object.keys(env)) { save[k] = process.env[k]; process.env[k] = env[k]; }
  try { return await fn(); }
  finally { for (const k of Object.keys(env)) { if (save[k] === undefined) delete process.env[k]; else process.env[k] = save[k]; } }
}

test("adopter-name: a valid ref proxies with the service token, no-store, returns the name", async () => {
  const calls = [];
  const real = global.fetch;
  global.fetch = async (url, opts) => { calls.push({ url, opts }); return { status: 200, json: async () => ({ reference: "UPD-2026-0007", name: "Shown" }) }; };
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await nameHandler({ query: { ref: "UPD-2026-0007" } }, res);
      assert.strictEqual(res.headers["Cache-Control"], "no-store");
      assert.deepStrictEqual(res.body, { reference: "UPD-2026-0007", name: "Shown" });
      assert.match(calls[0].url, /\/adopter-name\/UPD-2026-0007$/);
      assert.strictEqual(calls[0].opts.headers.Authorization, "Bearer tok");
    });
  } finally { global.fetch = real; }
});

test("adopter-name: a bad ref returns { name: null } and makes no upstream call", async () => {
  const calls = [];
  const real = global.fetch;
  global.fetch = async (u) => { calls.push(u); return { status: 200, json: async () => ({}) }; };
  try {
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await nameHandler({ query: { ref: "not-a-ref" } }, res);
      assert.deepStrictEqual(res.body, { name: null });
      assert.strictEqual(calls.length, 0, "no proxy call for an invalid ref");
      assert.strictEqual(res.headers["Cache-Control"], "no-store");
    });
  } finally { global.fetch = real; }
});

test("adopter-name: fails open (null) on 404, on a thrown fetch, and when unconfigured", async () => {
  const real = global.fetch;
  try {
    global.fetch = async () => ({ status: 404, json: async () => ({}) });
    await withEnv(ENV, async () => { const res = fakeRes(); await nameHandler({ query: { ref: "UPD-2026-0007" } }, res); assert.deepStrictEqual(res.body, { name: null }); });

    global.fetch = async () => { throw new Error("timeout"); };
    await withEnv(ENV, async () => { const res = fakeRes(); await nameHandler({ query: { ref: "UPD-2026-0007" } }, res); assert.deepStrictEqual(res.body, { name: null }); });

    let called = false;
    global.fetch = async () => { called = true; return { status: 200, json: async () => ({}) }; };
    await withEnv({ UPD_SIGNING_SERVICE_URL: "", UPD_SIGNING_SERVICE_TOKEN: "" }, async () => {
      const res = fakeRes(); await nameHandler({ query: { ref: "UPD-2026-0007" } }, res);
      assert.deepStrictEqual(res.body, { name: null });
      assert.strictEqual(called, false, "no call when unconfigured");
    });
  } finally { global.fetch = real; }
});

test("adopter-names: proxies the list, no-store, filters malformed entries, fails open to []", async () => {
  const real = global.fetch;
  try {
    global.fetch = async () => ({ status: 200, json: async () => ([
      { reference: "UPD-2026-0007", name: "A" }, { reference: "x" }, { name: "nope" }, { reference: "UPD-2026-0008", name: "B" },
    ]) });
    await withEnv(ENV, async () => {
      const res = fakeRes();
      await namesHandler({}, res);
      assert.strictEqual(res.headers["Cache-Control"], "no-store");
      assert.deepStrictEqual(res.body, [{ reference: "UPD-2026-0007", name: "A" }, { reference: "UPD-2026-0008", name: "B" }]);
    });

    global.fetch = async () => { throw new Error("down"); };
    await withEnv(ENV, async () => { const res = fakeRes(); await namesHandler({}, res); assert.deepStrictEqual(res.body, []); });
  } finally { global.fetch = real; }
});

test("both routes accept GET only — any other method is 405", async () => {
  await withEnv(ENV, async () => {
    const a = fakeRes(); await nameHandler({ method: "POST", query: { ref: "UPD-2026-0007" } }, a); assert.strictEqual(a.statusCode, 405);
    const b = fakeRes(); await namesHandler({ method: "DELETE" }, b); assert.strictEqual(b.statusCode, 405);
  });
});

test("the route sanitises names (bidi/control stripped; all-stripped -> null; list drops empties)", async () => {
  const real = global.fetch;
  const bidi = String.fromCharCode(0x202e), bell = String.fromCharCode(0x07), zwsp = String.fromCharCode(0x200b), bom = String.fromCharCode(0xfeff);
  try {
    global.fetch = async () => ({ status: 200, json: async () => ({ name: "A" + bidi + "B" + bell }) });
    await withEnv(ENV, async () => { const res = fakeRes(); await nameHandler({ query: { ref: "UPD-2026-0007" } }, res); assert.strictEqual(res.body.name, "AB"); });

    global.fetch = async () => ({ status: 200, json: async () => ({ name: zwsp }) });
    await withEnv(ENV, async () => { const res = fakeRes(); await nameHandler({ query: { ref: "UPD-2026-0007" } }, res); assert.strictEqual(res.body.name, null); });

    global.fetch = async () => ({ status: 200, json: async () => ([{ reference: "UPD-2026-0007", name: "  a\tb  " }, { reference: "UPD-2026-0008", name: bom }]) });
    await withEnv(ENV, async () => { const res = fakeRes(); await namesHandler({}, res); assert.deepStrictEqual(res.body, [{ reference: "UPD-2026-0007", name: "a b" }]); });
  } finally { global.fetch = real; }
});

test("the reference pattern matches the signing service's contract, from the one shared export", () => {
  // The service's pattern is /^UPD-\d{4}-(\d{4,}|T\d{1,15})$/ (upd-signing-service
  // src/server.js): four digits is a MINIMUM width. Every site copy now imports
  // the single definition in src/lib/referenceOrder.js; this pins it.
  assert.strictEqual(REFERENCE_PATTERN.source, "^UPD-\\d{4}-(\\d{4,}|T\\d{1,15})$");
  assert.strictEqual(REFERENCE_PATTERN, SHARED_REFERENCE_PATTERN, "the proxy re-exports the shared pattern, not a copy");
  for (const ok of ["UPD-2026-0001", "UPD-2026-0007", "UPD-2026-9999", "UPD-2026-10000", "UPD-2026-1234567", "UPD-2026-T7001", "UPD-2026-T1"]) assert.ok(REFERENCE_PATTERN.test(ok), ok);
  for (const bad of ["upd-2026-0001", "UPD-26-0001", "UPD-2026-007", "UPD-2026-X001", "UPD-2026-0001 ", "UPD-2026-T"]) assert.ok(!REFERENCE_PATTERN.test(bad), bad);
});
