// An AI adoption challenge is single-use. The same {challenge, signature}
// replayed to /api/adopt within its five minutes returns the FIRST adoption's
// stored facts and creates nothing. Exercised through the real handler with an
// injected Octokit, possession check, salt store and claims, plus one run
// against a real signing service. Every test names the branch it exercises.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

delete process.env.UPD_ATTESTATION_ENABLED;
process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";

import { makeAdoptHandler, NOTHING_PUBLISHED_MESSAGE, OUTCOME_UNKNOWN_MESSAGE } from "../api/adopt.js";
import { claimIdFor, claimIdForChallenge, serviceClaims } from "../api/_lib/confirmClaim.js";
import { putAdopterSalt, undoAdopterSalt } from "../api/_lib/saltStoreClient.js";
import { fakeClaims } from "./fake-claims.js";
import { fakeReferences } from "./fake-references.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import { haveService, makeWorld, startService, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const DID = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
// The fake verifier's canonical MAC for a challenge (the real one recomputes it).
const canon = (ch) => crypto.createHash("sha256").update(String(ch.mac)).digest("hex");
const answered = (status) => Object.assign(new Error(`HTTP ${status}`), { status, response: { status, headers: {} } });

function world({ createFailures = [] } = {}) {
  const created = [];
  const records = new Set();
  const undos = [];
  return {
    created, records, undos,
    newOctokit: () => ({
      search: { issuesAndPullRequests: async ({ q }) =>
        q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: created.length } } },
      issues: { create: async (args) => {
        if (createFailures.length) throw createFailures.shift();
        created.push(args);
        return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
      } },
    }),
    // As the real check returns it: the server-recomputed MAC, canonical hex.
    verifyPossession: async ({ challenge: ch }) => ({ ok: true, mac: canon(ch) }),
    references: fakeReferences(),
    saltStore: {
      put: async (a) => records.has(a.reference) ? { ok: false, status: 409, reason: "http_409" } : (records.add(a.reference), { ok: true, status: 201 }),
      undo: async (ref) => { undos.push(ref); return records.delete(ref) ? { ok: true, status: 204 } : { ok: false, status: 404 }; },
    },
  };
}

let ip = 0;
const challenge = (mac = crypto.randomBytes(8).toString("hex")) => ({ type: "adopt-pop-challenge", nonce: "n", did: DID, mac, issued_at: new Date().toISOString() });
const res = () => ({ statusCode: null, body: null, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });
async function adopt(handler, ch, extra = {}) {
  const r = res();
  await handler({
    method: "POST", headers: { "x-forwarded-for": `10.7.${Math.floor(++ip / 200)}.${ip % 200}` }, socket: {},
    body: {
      path: "ai-system", affirmation: true, tier: "ai",
      consent: { granted: true, at: "2026-11-26T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
      aiName: "Qzr Agent", platform: "Test", submissionType: "independent", briefStatement: "why",
      adopterDid: DID, challenge: ch, signature: "c2ln", ...extra,
    },
  }, r);
  return r;
}

for (const [label, extra] of [["ordinary AI", {}], ["single-individual AI", { servesSingleIndividual: true }]]) {
  test(`[replay, ${label}] the same challenge again returns the first adoption and creates nothing`, async () => {
    const w = world();
    const handler = makeAdoptHandler({ ...w, claims: fakeClaims() });
    const ch = challenge();
    const first = await adopt(handler, ch, extra);
    assert.strictEqual(first.statusCode, 200, JSON.stringify(first.body));
    const again = await adopt(handler, ch, extra);
    assert.strictEqual(again.statusCode, 200);
    assert.strictEqual(again.body.already_adopted, true);
    assert.strictEqual(again.body.reference, first.body.reference);
    assert.strictEqual(again.body.hash, first.body.hash, "the stored hash, not one recomputed from the replay");
    assert.strictEqual(again.body.issueUrl, first.body.issueUrl);
    assert.strictEqual(again.body.issueNumber, first.body.issueNumber);
    assert.strictEqual(w.created.length, 1, "no second issue");
    assert.strictEqual(w.records.size, extra.servesSingleIndividual ? 1 : 0, "no second salt record");
  });
}

test("[replay with a different aiName and custody] still the first adoption's facts; nothing from the replay echoed", async () => {
  const w = world();
  const handler = makeAdoptHandler({ ...w, claims: fakeClaims() });
  const ch = challenge();
  const first = await adopt(handler, ch);
  const again = await adopt(handler, ch, { aiName: "Qzr Impostor", keyCustody: "self_generated" });
  assert.strictEqual(again.body.reference, first.body.reference);
  assert.strictEqual(again.body.hash, first.body.hash);
  assert.ok(!JSON.stringify(again.body).includes("Impostor"), "the replayed name is never echoed");
  assert.deepStrictEqual(
    again.body.identity,
    { adopter_did: DID, attestation_url: `https://conscience.wiki/attestation/${first.body.reference}` },
    "only the MAC-bound did, and the attestation URL built from the stored reference",
  );
  assert.strictEqual(w.created.length, 1);
});

test("[concurrent submissions of one challenge] exactly one adoption; the other gets 409", async () => {
  const w = world();
  const handler = makeAdoptHandler({ ...w, claims: fakeClaims() });
  const ch = challenge();
  const [a, b] = await Promise.all([adopt(handler, ch), adopt(handler, ch)]);
  assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
  assert.strictEqual([a, b].find((x) => x.statusCode === 409).body.error, "adoption_in_progress");
  assert.strictEqual(w.created.length, 1);
});

test("[guard unavailable] fail closed: 503, nothing created", async () => {
  const w = world();
  const r = await adopt(makeAdoptHandler({ ...w, claims: fakeClaims({ unavailable: true }) }), challenge());
  assert.strictEqual(r.statusCode, 503);
  assert.deepStrictEqual(r.body, { error: "adoption_unavailable", message: NOTHING_PUBLISHED_MESSAGE });
  assert.strictEqual(w.created.length, 0);
});

test("[challenge expired at the service] 400 expired, nothing created", async () => {
  const w = world();
  const claims = { ...fakeClaims(), claim: async () => ({ ok: true, status: 410, json: { error: "expired" } }) };
  const r = await adopt(makeAdoptHandler({ ...w, claims }), challenge());
  assert.strictEqual(r.statusCode, 400);
  assert.strictEqual(r.body.reason, "expired");
  assert.strictEqual(w.created.length, 0);
});

test("[claim void — adoption erased] 410, nothing created", async () => {
  const w = world();
  const claims = fakeClaims();
  const ch = challenge();
  claims.void(claimIdForChallenge(canon(ch)));
  const r = await adopt(makeAdoptHandler({ ...w, claims }), ch);
  assert.strictEqual(r.statusCode, 410);
  assert.strictEqual(r.body.error, "adoption_erased");
  assert.strictEqual(w.created.length, 0);
});

test("[GitHub answered 4xx] the claim is released and the same challenge succeeds on retry — one adoption", async () => {
  const w = world({ createFailures: [answered(422)] });
  const claims = fakeClaims();
  const handler = makeAdoptHandler({ ...w, claims });
  const ch = challenge();
  const r1 = await adopt(handler, ch, { servesSingleIndividual: true });
  assert.strictEqual(r1.statusCode, 503);
  assert.strictEqual(claims.claims.has(claimIdForChallenge(canon(ch))), false, "released");
  assert.strictEqual(w.undos.length, 1, "the salt write was undone");
  const r2 = await adopt(handler, ch, { servesSingleIndividual: true });
  assert.strictEqual(r2.statusCode, 200);
  assert.strictEqual(w.created.length, 1);
});

test("[GitHub outcome unknown] the claim stays pending; a retry is 409, never a duplicate", async () => {
  const w = world({ createFailures: [answered(502)] });
  const claims = fakeClaims();
  const handler = makeAdoptHandler({ ...w, claims });
  const ch = challenge();
  const r1 = await adopt(handler, ch);
  assert.strictEqual(r1.statusCode, 500);
  assert.deepStrictEqual(r1.body, { error: "adoption_outcome_unknown", message: OUTCOME_UNKNOWN_MESSAGE });
  assert.strictEqual(claims.claims.get(claimIdForChallenge(canon(ch))).state, "pending");
  assert.strictEqual((await adopt(handler, ch)).statusCode, 409);
  assert.strictEqual(w.created.length, 0);
});

test("[claim ids] a challenge claim and a confirmation-link claim never coincide for the same input", () => {
  const x = "ab".repeat(32);
  assert.notStrictEqual(claimIdForChallenge(x), claimIdFor(`${x}.sig`));
  assert.match(claimIdForChallenge(x), /^[0-9a-f]{64}$/);
  // Only a canonical (server-recomputed) MAC is accepted — never a client spelling.
  for (const bad of [undefined, "", "AB".repeat(32), "q83vEjRWeJA", { mac: x }]) {
    assert.throws(() => claimIdForChallenge(bad), /verified MAC/, JSON.stringify(bad));
  }
});

// ── A respelled MAC, through the REAL verification ──
// The challenge's mac is decoded leniently (base64 or base64url, padded or not,
// stray characters ignored), so several spellings of the same MAC verify. The
// claim_id is derived from the MAC the server recomputes, so every spelling that
// verifies maps to the SAME claim and can never create a second adoption.

test("[respelled mac, real verification] every respelling that verifies maps to the same claim; only one adoption", async () => {
  const { mintAdoptChallenge, verifyAdoptionPossession } = await import("../api/adopt-challenge.js");
  const { didKeyFromRawPublicKey } = await import("../src/lib/didKey.js");
  const kp = crypto.generateKeyPairSync("ed25519");
  const der = kp.publicKey.export({ type: "spki", format: "der" });
  const did = didKeyFromRawPublicKey(new Uint8Array(der.subarray(12)));
  const minted = mintAdoptChallenge(did);
  const signature = crypto.sign(null, Buffer.from(minted.nonce, "utf8"), kp.privateKey).toString("base64");

  const std = minted.mac.replace(/-/g, "+").replace(/_/g, "/");
  const spellings = [minted.mac, `${minted.mac}=`, `${minted.mac}==`, std, `${std}=`, ` ${minted.mac}`, `${minted.mac}\n`];
  const verifiedIds = new Set();
  for (const mac of spellings) {
    const v = await verifyAdoptionPossession({ challenge: { ...minted, mac }, signature, did });
    if (v.ok) verifiedIds.add(claimIdForChallenge(v.mac));
  }
  assert.ok(verifiedIds.size >= 1, "the original spelling verifies");
  assert.strictEqual(verifiedIds.size, 1, "every spelling that verifies maps to ONE claim_id");

  // And through the handler, with the real verifier: one adoption, however spelled.
  const w = world();
  const handler = makeAdoptHandler({ ...w, verifyPossession: verifyAdoptionPossession, claims: fakeClaims() });
  const results = [];
  for (const mac of spellings) {
    results.push(await adopt(handler, { ...minted, mac }, { adopterDid: did, signature }));
  }
  assert.strictEqual(w.created.length, 1, "exactly one adoption");
  const ok = results.filter((r) => r.statusCode === 200);
  assert.strictEqual(ok.filter((r) => r.body.already_adopted !== true).length, 1);
  assert.ok(ok.slice(1).every((r) => r.body.already_adopted === true && r.body.reference === ok[0].body.reference));
  assert.ok(results.every((r) => r.statusCode === 200 || r.statusCode === 400), "anything else fails verification");
});

test("[respelled confirmation token, real verification] a respelled signature still verifies but maps to the same claim", async () => {
  const { signToken, verifyToken } = await import("../api/_lib/adoptToken.js");
  const token = signToken({ path: "person", date: "2026-11-26", tier: null, data: { fullName: "Qzr", email: "q@example.org" }, consent: null });
  const [p, sig] = token.split(".");
  const std = sig.replace(/-/g, "+").replace(/_/g, "/");
  const spellings = [token, `${p}.${sig}=`, `${p}.${std}`, `${p}.${sig}.extra`, `${p}.${sig}\n`];
  const ids = new Set();
  for (const t of spellings) {
    if (verifyToken(t).ok) ids.add(claimIdFor(t));
  }
  assert.strictEqual(ids.size, 1, "the claim is keyed on the signed payload segment, which cannot be respelled");
  assert.strictEqual(verifyToken(` ${token}`).ok, false, "respelling the payload breaks the signature");
});

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;
// The real allocator refuses every reference until a counter is seeded.
async function seedService(origin, year, last) {
  const r = await fetch(`${origin}/reference-seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ year, last }),
  });
  assert.strictEqual(r.status, 200, `seed: ${await r.text()}`);
}

test("[real service] the same challenge twice creates exactly one adoption, and the repeat carries the stored hash", { skip }, async (t) => {
  const svcWorld = makeWorld();
  const keyPath = path.join(svcWorld.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  svcWorld.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(svcWorld);
  t.after(async () => { await service.stop(); svcWorld.cleanup(); });
  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };
  await seedService(service.origin, new Date().getUTCFullYear(), 0);

  const w = world();
  const handler = makeAdoptHandler({
    ...w,
    claims: serviceClaims(env),
    references: { allocate: (a) => allocateReference(a, env) },
    saltStore: { put: (a) => putAdopterSalt(a, env), undo: (ref) => undoAdopterSalt(ref, env) },
  });
  const ch = challenge();
  const first = await adopt(handler, ch, { servesSingleIndividual: true });
  assert.strictEqual(first.statusCode, 200, JSON.stringify(first.body));
  const again = await adopt(handler, ch, { servesSingleIndividual: true });
  assert.strictEqual(again.body.already_adopted, true);
  assert.strictEqual(again.body.reference, first.body.reference);
  assert.strictEqual(again.body.hash, first.body.hash);
  assert.strictEqual(w.created.length, 1);
});
