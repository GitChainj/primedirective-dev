// The signed attestation reaches the adopter (Gate 3 #28, part a). When one is
// issued, POST /api/adopt and POST /api/adopt-confirm return it, exactly as
// issued, with the public URL that serves it; when none is issued the adoption
// stands and the response says so plainly. A repeat carries the URL only. The
// issuance itself is injected here (the real one is exercised end to end in
// test/venture-attestation.test.js and test/attestation-route.test.js).

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";

process.env.ADOPT_TOKEN_SECRET = process.env.ADOPT_TOKEN_SECRET || "test-adopt-token-secret";
process.env.SMTP_HOST = "smtp.test";
process.env.SMTP_PORT = "587";
process.env.SMTP_USER = "u";
process.env.SMTP_PASS = "p";
process.env.SMTP_FROM = "UPD <no-reply@test>";
delete process.env.UPD_ATTESTATION_ENABLED;

import nodemailer from "nodemailer";
const sent = [];
nodemailer.createTransport = () => ({
  sendMail: async (msg) => { sent.push(msg); return { messageId: "test" }; },
  verify: async () => true,
});

import { makeAdoptHandler } from "../api/adopt.js";
import { makeAdoptConfirmHandler } from "../api/adopt-confirm.js";
import { confirmResponseBody } from "../api/_lib/confirmResponse.js";
import { attestationUrl } from "../api/_lib/attestation.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { fakeClaims } from "./fake-claims.js";
import { fakeReferences } from "./fake-references.js";

const DID = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
const ISSUED_NOTE = "The Foundation has signed an attestation of this adoption, which anyone can verify independently against the Foundation's published root key. It attests the adoption, not your identity: who controls your key remains self-asserted, and is proved only by answering a challenge.";
const NOT_ISSUED_NOTE = "The adoption is recorded, but no Foundation-signed attestation was issued for it this time. Until one is, please do not describe this adoption as Foundation-signed, certified or attested.";

// What the signing service returns from /issue, shaped enough for these tests.
const signed = (facts) => ({ reference: facts.reference, adoption_path: facts.adoptionPath, adopter_identity_verification: "self_declared", signature: "c2lnbmVk" });

// Injected issuance: ok (the document), refused, or throwing.
function issuer(mode) {
  const calls = [];
  const fn = async (facts) => {
    calls.push(facts);
    if (mode === "ok") return { ok: true, attestation: signed(facts) };
    if (mode === "refused") return { ok: false, reason: "HTTP 400" };
    throw new Error("boom");
  };
  return { fn, calls };
}

function gitHub() {
  const created = [];
  return {
    created,
    newOctokit: () => ({
      search: { issuesAndPullRequests: async ({ q }) =>
        q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: created.length } } },
      issues: { create: async (args) => {
        created.push(args);
        return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
      } },
    }),
  };
}
const saltStore = () => {
  const records = new Set();
  return {
    put: async (a) => records.has(a.reference) ? { ok: false, status: 409, reason: "http_409" } : (records.add(a.reference), { ok: true, status: 201, prefsKey: "a".repeat(64) }),
    undo: async (ref) => records.delete(ref) ? { ok: true, status: 204 } : { ok: false, status: 404 },
  };
};
const res = () => ({ statusCode: null, body: null, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });
// As the real response leaves the server: undefined keys are dropped.
const wire = (body) => JSON.parse(JSON.stringify(body));

// ── POST /api/adopt (the AI path) ──

let ip = 0;
const canon = (ch) => crypto.createHash("sha256").update(String(ch.mac)).digest("hex");
function adoptHandler({ enabled, mode }) {
  const gh = gitHub();
  const iss = issuer(mode);
  const handler = makeAdoptHandler({
    newOctokit: gh.newOctokit,
    verifyPossession: async ({ challenge: ch }) => ({ ok: true, mac: canon(ch) }),
    references: fakeReferences(),
    saltStore: saltStore(),
    claims: fakeClaims(),
    attestationEnabled: () => enabled,
    issueAttestation: iss.fn,
  });
  return { handler, iss };
}
async function adopt(handler, ch) {
  const r = res();
  await handler({
    method: "POST", headers: { "x-forwarded-for": `10.9.${Math.floor(++ip / 200)}.${ip % 200}` }, socket: {},
    body: {
      path: "ai-system", affirmation: true, tier: "ai",
      consent: { granted: true, at: "2026-11-26T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
      aiName: "Qzd Agent", platform: "Test", submissionType: "independent", briefStatement: "why",
      adopterDid: DID, challenge: ch, signature: "c2ln",
    },
  }, r);
  return r;
}
const challenge = () => ({ type: "adopt-pop-challenge", nonce: "n", did: DID, mac: crypto.randomBytes(8).toString("hex"), issued_at: new Date().toISOString() });

test("[adopt] issued: the response carries the signed document, exactly as issued, and where it is served", async () => {
  const { handler, iss } = adoptHandler({ enabled: true, mode: "ok" });
  const r = await adopt(handler, challenge());
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  const id = wire(r.body).identity;
  assert.strictEqual(iss.calls.length, 1);
  assert.strictEqual(id.foundation_attestation, "issued");
  assert.strictEqual(id.foundation_attestation_note, ISSUED_NOTE);
  assert.deepStrictEqual(id.attestation, signed(iss.calls[0]), "the document the service returned, untouched");
  assert.strictEqual(id.attestation_url, `https://conscience.wiki/attestation/${r.body.reference}`);
  assert.strictEqual(id.assurance, "self_asserted", "the identity is still self-asserted");
});

for (const [label, opts] of [
  ["switched off", { enabled: false, mode: "ok" }],
  ["refused by the service", { enabled: true, mode: "refused" }],
  ["failed outright", { enabled: true, mode: "throw" }],
]) {
  test(`[adopt] not issued (${label}): the adoption stands and the response says no attestation was issued`, async () => {
    const { handler, iss } = adoptHandler(opts);
    const r = await adopt(handler, challenge());
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    const id = wire(r.body).identity;
    assert.strictEqual(iss.calls.length, opts.enabled ? 1 : 0);
    assert.strictEqual(id.foundation_attestation, "not_issued");
    assert.strictEqual(id.foundation_attestation_note, NOT_ISSUED_NOTE);
    assert.strictEqual("attestation" in id, false, "no document key at all");
    assert.strictEqual("attestation_url" in id, false, "and no URL to nothing");
  });
}

test("[adopt, repeat] the same challenge again carries the attestation URL only", async () => {
  const { handler } = adoptHandler({ enabled: true, mode: "ok" });
  const ch = challenge();
  const first = await adopt(handler, ch);
  const again = await adopt(handler, ch);
  assert.strictEqual(again.body.already_adopted, true);
  assert.deepStrictEqual(again.body.identity, {
    adopter_did: DID,
    attestation_url: `https://conscience.wiki/attestation/${first.body.reference}`,
  });
});

// ── POST /api/adopt-confirm (person, venture and organisation paths) ──

const CONSENT = { granted: true, at: "2026-11-26T00:00:00Z", disclosureVersion: "consent-disclosure-1.3", identityClass: "public_name" };
function confirmHandler({ enabled, mode }) {
  const gh = gitHub();
  const iss = issuer(mode);
  const handler = makeAdoptConfirmHandler({
    newOctokit: gh.newOctokit,
    claims: fakeClaims(),
    saltStore: saltStore(),
    references: fakeReferences(),
    attestationEnabled: () => enabled,
    issueAttestation: iss.fn,
  });
  return { handler, iss };
}
const ventureToken = () => signToken({
  path: "person", date: "2026-11-26", tier: "venture",
  data: { fullName: "Qzd Venture", subType: "founder", representativeName: "Qzd Founder", email: "v@example.org" },
  consent: CONSENT,
});
async function confirm(handler, token) {
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  return r;
}

test("[confirm, venture] issued: the confirmation carries the signed document and where it is served", async () => {
  const { handler, iss } = confirmHandler({ enabled: true, mode: "ok" });
  const r = await confirm(handler, ventureToken());
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.strictEqual(iss.calls.length, 1);
  assert.strictEqual(iss.calls[0].adoptionPath, "person", "a venture is attested on its ledger path");
  assert.deepStrictEqual(r.body.attestation, signed(iss.calls[0]));
  assert.strictEqual(r.body.attestation_url, attestationUrl(r.body.reference));
  assert.strictEqual(r.body.attestation_url, `https://conscience.wiki/attestation/${r.body.reference}`);
});

for (const [label, opts] of [
  ["switched off", { enabled: false, mode: "ok" }],
  ["refused by the service", { enabled: true, mode: "refused" }],
  ["failed outright", { enabled: true, mode: "throw" }],
]) {
  test(`[confirm] not issued (${label}): the adoption stands, attestation and URL are null`, async () => {
    const { handler } = confirmHandler(opts);
    const r = await confirm(handler, ventureToken());
    assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
    assert.strictEqual(r.body.attestation, null);
    assert.strictEqual(r.body.attestation_url, null);
  });
}

test("[confirm, repeat opening] the URL only, never a document", async () => {
  const { handler } = confirmHandler({ enabled: true, mode: "ok" });
  const token = ventureToken();
  const first = await confirm(handler, token);
  const again = await confirm(handler, token);
  assert.strictEqual(again.body.already_confirmed, true);
  assert.strictEqual(again.body.attestation, null);
  assert.strictEqual(again.body.attestation_url, `https://conscience.wiki/attestation/${first.body.reference}`);
});

// ── The pure body ──

test("[confirmResponseBody] carries the document and URL when given, null otherwise", () => {
  const base = {
    issue: { html_url: "https://github.com/example/repo/issues/1", number: 1 },
    reference: "UPD-2026-0001", hash: "h", adoptionDate: "2026-11-26", adopterCommitment: "c", saltHex: "s",
    prefsKey: null, path: "person", tier: "individual", displayBlocked: false, nameDisplayed: false,
    adopterName: "N", data: { email: "p@example.org" },
  };
  const doc = { reference: "UPD-2026-0001", signature: "x" };
  const withDoc = confirmResponseBody({ ...base, attestation: doc, attestationUrl: attestationUrl("UPD-2026-0001") });
  assert.deepStrictEqual(withDoc.attestation, doc);
  assert.strictEqual(withDoc.attestation_url, "https://conscience.wiki/attestation/UPD-2026-0001");
  const without = confirmResponseBody(base);
  assert.strictEqual(without.attestation, null);
  assert.strictEqual(without.attestation_url, null);
});

test("[one host] attestation_url and every URL the document names share https://conscience.wiki", async () => {
  const { buildUnsignedAttestation, ATTESTATION_BASE } = await import("../api/_lib/attestation.js");
  const { commitAdopterName } = await import("../src/lib/adopterCommitment.js");
  assert.strictEqual(ATTESTATION_BASE, "https://conscience.wiki");
  assert.strictEqual(attestationUrl("UPD-2026-0007"), "https://conscience.wiki/attestation/UPD-2026-0007");
  const doc = buildUnsignedAttestation({
    reference: "UPD-2026-0007",
    adopterCommitment: await commitAdopterName("Qzh", Buffer.alloc(16, 1)),
    adoptionDate: "2026-11-26", adoptionPath: "person", identityClass: "public_name",
    siteUrl: "https://elsewhere.example", // no longer honoured: one host, always
  });
  for (const k of ["intermediate_cert_url", "verification_url", "revocation_check_url", "transparency_log_url"]) {
    assert.ok(doc[k].startsWith(`${ATTESTATION_BASE}/`), `${k} = ${doc[k]}`);
  }
  // The contract documents the same host for the public route.
  const fs = await import("node:fs");
  const contract = JSON.parse(fs.readFileSync(new URL("../public/.well-known/ai-adoption-contract.json", import.meta.url), "utf8"));
  assert.match(contract.verification.signed_attestation, /^GET https:\/\/conscience\.wiki\/attestation\/\{reference\} /);
});
