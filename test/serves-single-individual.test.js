// servesSingleIndividual is a load-bearing declaration: a true value sends an AI
// down the ERASABLE, name-hidden (salted-commitment) route AND skips the cleartext
// name gate. So ONLY a real boolean true may count — a string "true", 1, or any
// other truthy value must NOT, or a non-boolean could dodge the gate. This pins
// the strict coercion at the routing site (createAdoptionIssue).

import test from "node:test";
import assert from "node:assert";
import { createAdoptionIssue } from "../api/_lib/adoptionCore.js";
import { fakeReferences } from "./fake-references.js";

async function runAI(servesSingleIndividual) {
  const created = [];
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) =>
      q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } } },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: `https://example.invalid/i/${created.length}`, number: created.length } }; } },
  };
  let putArgs = null;
  const saltStore = { put: async (a) => { putArgs = a; return { ok: true, status: 201 }; } };
  const data = {
    aiName: "Aria", platform: "P", adopterDid: "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK",
    submissionType: "independent", briefStatement: "x", servesSingleIndividual,
  };
  const result = await createAdoptionIssue(octokit, { path: "ai-system", data, adoptionDate: "2026-11-14" }, { saltStore, references: fakeReferences() });
  return { putArgs, issue: created[0], result };
}

test("a real boolean true routes the AI to the erasable, name-hidden (commitment) path", async () => {
  const yes = await runAI(true);
  assert.ok(yes.putArgs, "boolean true -> a salt record is stored (the commitment route)");
  assert.ok(!yes.issue.title.includes("Aria"), "the name is NOT in the public issue title");
});

test("non-boolean truthy/falsey values do NOT count as single-individual — the name publishes cleartext", async () => {
  for (const v of ["true", "false", 1, 0, false]) {
    const r = await runAI(v);
    assert.strictEqual(r.putArgs, null, `${JSON.stringify(v)} must not take the commitment route`);
    assert.ok(r.issue.title.includes("Aria"), `${JSON.stringify(v)} -> the name is published cleartext in the title (and is therefore gated)`);
  }
});

// The handler refuses a present-but-non-boolean value outright, before
// validate(), proof-of-possession or any GitHub call, on every path.
function fakeRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}
const fakeReq = (body) => ({ method: "POST", headers: {}, socket: { remoteAddress: "127.0.0.1" }, body });
function handlerBody(path, overrides = {}) {
  return {
    path,
    affirmation: true,
    consent: { granted: true, at: "2026-11-14T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" },
    aiName: "Aria Assistant",
    platform: "Example Platform",
    adopterDid: "did:key:z6MkhaXgBZDvotDkL5257faiztiGiC2QtKLGpbnnEGta2doK",
    challenge: { nonce: "n", mac: "m", exp: 1 },
    signature: "c2ln",
    submissionType: "independent",
    briefStatement: "I keep the covenant.",
    ...overrides,
  };
}
const NOT_BOOLEAN = "servesSingleIndividual must be true or false";

test("the handler refuses a servesSingleIndividual that is present but not a boolean", async () => {
  const { default: handler } = await import("../api/adopt.js");
  for (const v of ["true", "false", 1, 0, null, {}, []]) {
    const res = fakeRes();
    await handler(fakeReq(handlerBody("ai-system", { servesSingleIndividual: v })), res);
    assert.strictEqual(res.statusCode, 400, `${JSON.stringify(v)}: ${JSON.stringify(res.body)}`);
    assert.deepStrictEqual(res.body, { error: NOT_BOOLEAN }, JSON.stringify(v));
  }
  // Every path, not only ai-system.
  const res = fakeRes();
  await handler(fakeReq({ path: "person", affirmation: true, consent: handlerBody("person").consent, servesSingleIndividual: "true" }), res);
  assert.strictEqual(res.statusCode, 400);
  assert.deepStrictEqual(res.body, { error: NOT_BOOLEAN });
});

test("the handler accepts true, false, or no servesSingleIndividual at all", async () => {
  const { default: handler } = await import("../api/adopt.js");
  for (const overrides of [{ servesSingleIndividual: true }, { servesSingleIndividual: false }, {}]) {
    const res = fakeRes();
    await handler(fakeReq(handlerBody("ai-system", overrides)), res);
    assert.ok(!(res.body && res.body.error === NOT_BOOLEAN), `${JSON.stringify(overrides)} must not be refused as non-boolean`);
  }
});
