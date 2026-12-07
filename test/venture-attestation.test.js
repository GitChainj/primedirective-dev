// A Founding Venture is attested like every other adoption, and its attestation
// says no more than was checked. A venture adopts on the person path (tier
// "venture") through the real adopt-confirm handler, with attestation switched
// on against a real signing service; the signed document is then read back from
// the service's own GET /attestation/<reference>. Injected: GitHub only (and
// nodemailer, stubbed). The salt store, the reference allocator, the claim store
// and the attestation are all the real service.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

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

import { makeAdoptConfirmHandler } from "../api/adopt-confirm.js";
import { putAdopterSalt } from "../api/_lib/saltStoreClient.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import { serviceClaims } from "../api/_lib/confirmClaim.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { haveService, makeWorld, startService, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;

// The signing service's year bounds accept only a current date.
const TODAY = new Date().toISOString().slice(0, 10);
const YEAR = Number(TODAY.slice(0, 4));

const VENTURE = {
  fullName: "Qzv Founding Venture",
  representativeName: "Qzv Founder",
  email: "founder@example.org",
};
// The class the venture adopter is shown at consent (identityClassFor("person")).
const CONSENT = { granted: true, at: `${TODAY}T00:00:00Z`, disclosureVersion: "consent-disclosure-1.3", identityClass: "public_name" };

function fakeGitHub() {
  const created = [];
  return {
    created,
    octokit: {
      search: { issuesAndPullRequests: async ({ q }) =>
        q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: created.length } } },
      issues: { create: async (args) => {
        created.push(args);
        return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
      } },
    },
  };
}
const res = () => ({ statusCode: null, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });

test("[real service] a Founding Venture is attested on the person path as self-declared, never as a verified organisation", { skip }, async (t) => {
  const world = makeWorld();
  const keyPath = path.join(world.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  world.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(world);

  // Attestation is read from process.env by the handler; switch it on for this
  // test only and put it back afterwards.
  const ATT = {
    UPD_ATTESTATION_ENABLED: "1",
    UPD_SIGNING_SERVICE_URL: service.origin,
    UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN,
  };
  const saved = Object.fromEntries(Object.keys(ATT).map((k) => [k, process.env[k]]));
  Object.assign(process.env, ATT);
  t.after(async () => {
    for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    await service.stop();
    world.cleanup();
  });

  const seeded = await fetch(`${service.origin}/reference-seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ year: YEAR, last: 0 }),
  });
  assert.strictEqual(seeded.status, 200, `seed: ${await seeded.text()}`);

  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };
  const gh = fakeGitHub();
  const handler = makeAdoptConfirmHandler({
    newOctokit: () => gh.octokit,
    claims: serviceClaims(env),
    saltStore: { put: (a) => putAdopterSalt(a, env) },
    references: { allocate: (a) => allocateReference(a, env) },
  });

  // Exactly what the adoption form posts for a venture (Adopt.jsx buildSubmission).
  const token = signToken({ path: "person", date: TODAY, tier: "venture", data: VENTURE, consent: CONSENT });
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  const reference = r.body.reference;
  assert.strictEqual(reference, `UPD-${YEAR}-0001`);
  // A venture's issue publishes no venture type: it reads like an individual's.
  assert.ok(!/### Type|Founding Venture —/.test(gh.created[0].body), "the ledger issue publishes no venture type");

  // The signed document, as the service stored it.
  const got = await fetch(`${service.origin}/attestation/${reference}`, { headers: { Authorization: `Bearer ${SERVICE_TOKEN}` } });
  assert.strictEqual(got.status, 200, "an attestation was issued and stored for the venture");
  const doc = await got.json();
  assert.strictEqual(doc.reference, reference);
  assert.strictEqual(doc.adoption_path, "person", "matches the venture's ledger path (the hash is computed over person)");
  assert.strictEqual(doc.adopter_identity_class, "public_name", "the class the venture was shown at consent");
  assert.strictEqual(doc.adopter_identity_verification, "self_declared", "nothing implies a check that never happened");
  assert.ok(doc.signature, "signed");
  // Nothing in it reads as a verified organisation, and the venture's name is not in it.
  assert.notStrictEqual(doc.adoption_path, "organisation");
  assert.notStrictEqual(doc.adopter_identity_class, "organizational");
  assert.strictEqual("adopter" in doc, false);
  assert.match(doc.adopter_commitment, /^sha256-salted:[0-9a-f]{64}$/);
  assert.strictEqual(doc.adopter_commitment, r.body.adopter_commitment);
  assert.ok(!JSON.stringify(doc).includes(VENTURE.fullName), "the venture name appears nowhere in the signed document");

  // The adopter received that same signed document in the confirmation, with
  // the public address that serves it.
  assert.deepStrictEqual(r.body.attestation, doc, "the confirmation returns the document the service stored");
  assert.strictEqual(r.body.attestation_url, `https://conscience.wiki/attestation/${reference}`);
});
