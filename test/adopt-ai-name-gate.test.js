// 3d-b-AI: the offensive-name gate on the AI self-adoption path. A non-single-
// individual AI publishes its name in cleartext on the ledger and has no display
// opt-in, so a blocked name REJECTS the adoption (400 + a machine-readable code)
// — it runs before proof-of-possession and before any GitHub call. A single-
// individual AI (name held as a commitment, never published) is not gated.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import handler from "../api/adopt.js";

function fakeRes() {
  return {
    statusCode: null, body: null, headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };
}

// A body that passes method, rate-limit, affirmation, consent and validate() for
// the ai-system path, so the only thing under test is the name gate.
function aiBody(overrides = {}) {
  return {
    path: "ai-system",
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
const fakeReq = (body) => ({ method: "POST", headers: {}, socket: { remoteAddress: "127.0.0.1" }, body });

test("an offensive name on a non-single-individual AI is rejected 400 with code offensive_name, before any GitHub call", async () => {
  const res = fakeRes();
  // No GITHUB_TOKEN / proof-of-possession config is needed: the gate runs first.
  await handler(fakeReq(aiBody({ aiName: "Shit Bot" })), res);
  assert.strictEqual(res.statusCode, 400, JSON.stringify(res.body));
  assert.strictEqual(res.body.code, "offensive_name");
  assert.match(res.body.error, /different name/);
  assert.ok(!/shit/i.test(res.body.error), "the message never echoes the matched word");
});

test("a single-individual AI is NOT gated — its name is a commitment, never published", async () => {
  const res = fakeRes();
  await handler(fakeReq(aiBody({ aiName: "Shit Bot", servesSingleIndividual: true })), res);
  // Whatever happens downstream (proof-of-possession etc.), it must NOT be the
  // name gate: the gate was skipped.
  assert.ok(!(res.statusCode === 400 && res.body && res.body.code === "offensive_name"),
    `single-individual AI must not be name-gated (got ${res.statusCode} ${JSON.stringify(res.body)})`);
});

test("a clean name on a non-single-individual AI passes the gate (any later refusal is not the gate)", async () => {
  const res = fakeRes();
  await handler(fakeReq(aiBody({ aiName: "Aria Assistant" })), res);
  assert.ok(!(res.body && res.body.code === "offensive_name"), "a clean AI name is not blocked");
});

test("both functions that run the gate bundle the lists (vercel.json includeFiles) — else the fail-safe would block every name in production", () => {
  const vercel = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "vercel.json"), "utf8"));
  for (const fn of ["api/adopt.js", "api/adopt-confirm.js"]) {
    const inc = vercel.functions?.[fn]?.includeFiles;
    assert.ok(inc && inc.includes("src/data"), `${fn} must includeFiles src/data (got ${JSON.stringify(inc)})`);
  }
});
