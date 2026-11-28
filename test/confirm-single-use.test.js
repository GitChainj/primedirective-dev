// A confirmation link is single-use. Exercised through the real adopt-confirm
// and send-welcome handlers (injected Octokit, salt store and claims; nodemailer
// stubbed), plus the page's pure retry logic, plus one end-to-end run against a
// real signing service. Every test names the branch it exercises.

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

import { makeAdoptConfirmHandler, ERASED_MESSAGE, NOT_RECORDED_MESSAGE } from "../api/adopt-confirm.js";
import { undoAdopterSalt } from "../api/_lib/saltStoreClient.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import { fakeReferences } from "./fake-references.js";
import { makeSendWelcomeHandler, SEND_LIMIT_MESSAGE } from "../api/send-welcome.js";
import { claimIdFor, serviceClaims, issueNumberFrom } from "../api/_lib/confirmClaim.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { putAdopterSalt } from "../api/_lib/saltStoreClient.js";
import {
  confirmWithRetry, STUCK_MESSAGE, ERASED_TEXT, SEND_LIMIT_TEXT, SECOND_OPENING_TEXT,
  CONFIRM_RETRIES, showSaltPanel,
} from "../src/lib/confirmPage.js";
import { fakeClaims } from "./fake-claims.js";
import { haveService, makeWorld, startService, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const CONSENT = { granted: true, at: "2026-11-26T00:00:00Z", disclosureVersion: "consent-disclosure-1.3", identityClass: "public_name" };
// The real-service tests adopt TODAY (UTC), so the signing service's year bounds
// always accept the date; the fake tests keep a fixed date.
const TODAY = new Date().toISOString().slice(0, 10);
const YEAR = Number(TODAY.slice(0, 4));
const personToken = (date = "2026-11-26") => signToken({
  path: "person", date, tier: "individual",
  data: { fullName: "Qzt Person", email: "adopter@example.org" }, consent: CONSENT,
});

// A fake GitHub and salt store. The salt store enforces the service's 409 on a
// reference that already has a record, and implements undo. createFailures is a
// queue of errors issues.create throws before it starts succeeding.
function world({ saltFails = false, taken = [], createFailures = [], records = new Set(taken) } = {}) {
  const created = [];
  const saltPuts = [];
  const undos = [];
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) =>
      q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: created.length } } },
    issues: { create: async (args) => {
      if (createFailures.length) throw createFailures.shift();
      created.push(args);
      return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
    } },
  };
  const saltStore = {
    put: async (a) => {
      saltPuts.push(a.reference);
      if (saltFails) return { ok: false, status: 503, reason: "http_503" };
      if (records.has(a.reference)) return { ok: false, status: 409, reason: "http_409" };
      records.add(a.reference);
      return { ok: true, status: 201, prefsKey: "a".repeat(64) };
    },
    undo: async (ref) => {
      undos.push(ref);
      return records.delete(ref) ? { ok: true, status: 204 } : { ok: false, status: 404, reason: "http_404" };
    },
  };
  return { created, saltPuts, undos, records, octokit, saltStore, references: fakeReferences() };
}
// GitHub ANSWERED (Octokit RequestError carries a response). Only a 4xx means
// "refused, nothing created"; a 5xx with a response is an UNKNOWN outcome.
const answered = (status) => Object.assign(new Error(`HTTP ${status}`), { status, response: { status, headers: {} } });
// Outcome UNKNOWN: no response (timeout / network). Octokit may still set status 500.
const unknown = () => Object.assign(new Error("socket hang up"), { status: 500 });
const res = () => ({ statusCode: null, body: null, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });
async function open(handler, token) {
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  return r;
}
const consentEmails = () => sent.filter((m) => /^Consent record/.test(m.subject)).length;

test("[first opening] creates one adoption, shows the salt, finalises the claim", async () => {
  sent.length = 0;
  const w = world();
  const claims = fakeClaims();
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const token = personToken();
  const r = await open(handler, token);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.ok(r.body.salt, "the salt is shown on the first opening");
  assert.strictEqual(r.body.already_confirmed, undefined);
  assert.strictEqual(showSaltPanel(r.body), true);
  assert.strictEqual(w.created.length, 1);
  assert.strictEqual(w.saltPuts.length, 1);
  assert.strictEqual(consentEmails(), 1);
  const c = claims.claims.get(claimIdFor(token));
  assert.strictEqual(c.state, "done");
  assert.strictEqual(c.result.reference, r.body.reference);
  assert.ok(!JSON.stringify(c.result).includes("Qzt"), "the stored result carries no name");
  assert.ok(!("salt" in c.result) && !("prefs_key" in c.result));
});

test("[second opening, claim done] same reference and Mark facts, no salt, nothing created or sent", async () => {
  sent.length = 0;
  const w = world();
  const claims = fakeClaims();
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const token = personToken();
  const first = await open(handler, token);
  const second = await open(handler, token);
  assert.strictEqual(second.statusCode, 200);
  assert.strictEqual(second.body.already_confirmed, true);
  assert.strictEqual(second.body.reference, first.body.reference);
  assert.strictEqual(second.body.date, first.body.date);
  assert.strictEqual(second.body.name_displayed, first.body.name_displayed);
  assert.strictEqual(second.body.issueNumber, first.body.issueNumber, "issue number recovered for verification polling");
  assert.strictEqual(second.body.salt, undefined, "the salt is shown once only");
  assert.strictEqual(second.body.prefs_key, null);
  assert.strictEqual(showSaltPanel(second.body), false);
  assert.strictEqual(w.created.length, 1, "no second issue");
  assert.strictEqual(w.saltPuts.length, 1, "no second salt-store record");
  assert.strictEqual(consentEmails(), 1, "no second consent email");
});

test("[concurrent openings] exactly one adoption; the other gets 409 in progress", async () => {
  const w = world();
  const claims = fakeClaims();
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const token = personToken();
  const [a, b] = await Promise.all([open(handler, token), open(handler, token)]);
  assert.deepStrictEqual([a.statusCode, b.statusCode].sort(), [200, 409]);
  assert.strictEqual([a, b].find((x) => x.statusCode === 409).body.error, "confirmation_in_progress");
  assert.strictEqual(w.created.length, 1);
});

test("[guard unavailable] fail closed: 503, nothing created", async () => {
  sent.length = 0;
  const w = world();
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims: fakeClaims({ unavailable: true }), saltStore: w.saltStore, references: w.references });
  const r = await open(handler, personToken());
  assert.strictEqual(r.statusCode, 503);
  assert.strictEqual(r.body.error, "confirmation_unavailable");
  assert.strictEqual(w.created.length, 0);
  assert.strictEqual(w.saltPuts.length, 0);
  assert.strictEqual(sent.length, 0);
});

test("[claim void — adoption erased] 410 with the erased message, nothing created", async () => {
  const w = world();
  const claims = fakeClaims();
  const token = personToken();
  claims.void(claimIdFor(token));
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const r = await open(handler, token);
  assert.strictEqual(r.statusCode, 410);
  assert.strictEqual(r.body.error, "adoption_erased");
  assert.strictEqual(r.body.message, ERASED_MESSAGE);
  assert.strictEqual(ERASED_TEXT, ERASED_MESSAGE, "the page and the server say the same");
  assert.strictEqual(w.created.length, 0);
  assert.strictEqual(w.saltPuts.length, 0);
});

test("[salt store refused] the claim is released and the link works on retry — one adoption", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const failing = world({ saltFails: true });
  const r1 = await open(makeAdoptConfirmHandler({ newOctokit: () => failing.octokit, claims, saltStore: failing.saltStore, references: failing.references }), token);
  assert.strictEqual(r1.statusCode, 503);
  assert.strictEqual(failing.created.length, 0, "nothing public");
  assert.ok(claims.calls.includes("release"));
  assert.strictEqual(claims.claims.has(claimIdFor(token)), false, "released");
  const working = world();
  const r2 = await open(makeAdoptConfirmHandler({ newOctokit: () => working.octokit, claims, saltStore: working.saltStore, references: working.references }), token);
  assert.strictEqual(r2.statusCode, 200);
  assert.strictEqual(working.created.length, 1);
});

test("[GitHub answered 4xx] salt write undone, claim released, 503 — and a retry succeeds with a FRESH reference, the first left as a gap", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world({ createFailures: [answered(422)] });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const r1 = await open(handler, token);
  assert.strictEqual(r1.statusCode, 503);
  assert.strictEqual(r1.body.message, NOT_RECORDED_MESSAGE);
  assert.strictEqual(w.created.length, 0, "nothing public");
  assert.deepStrictEqual(w.undos, [w.saltPuts[0]], "the just-written salt record was undone");
  assert.strictEqual(w.records.size, 0);
  assert.strictEqual(claims.claims.has(claimIdFor(token)), false, "claim released");
  const r2 = await open(handler, token);
  assert.strictEqual(r2.statusCode, 200);
  assert.strictEqual(w.saltPuts[0], "UPD-2026-0001");
  assert.strictEqual(r2.body.reference, "UPD-2026-0002", "the allocator never reissues a number: the refused one is a gap");
  assert.strictEqual(w.references.calls.length, 2, "one reservation per attempt");
  assert.strictEqual(w.created.length, 1);
});

test("[GitHub answered 4xx, undo fails] the claim is still released; the retry takes a fresh reference", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world({ createFailures: [answered(403)] });
  w.saltStore.undo = async (ref) => { w.undos.push(ref); return { ok: false, status: 0, reason: "network" }; };
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  assert.strictEqual((await open(handler, token)).statusCode, 503);
  assert.strictEqual(claims.claims.has(claimIdFor(token)), false, "released even though the undo failed");
  const r2 = await open(handler, token);
  assert.strictEqual(r2.statusCode, 200);
  assert.notStrictEqual(r2.body.reference, w.saltPuts[0], "the stuck record's reference is never reused");
  assert.ok(w.records.has(w.saltPuts[0]), "the record the undo could not remove is left for the steward");
});

test("[GitHub outcome unknown, no response] no undo, the claim stays pending, a retry is 409 — never a duplicate", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world({ createFailures: [unknown()] });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const r1 = await open(handler, token);
  assert.strictEqual(r1.statusCode, 500);
  assert.deepStrictEqual(w.undos, [], "an issue may exist: nothing is undone");
  assert.strictEqual(claims.claims.get(claimIdFor(token)).state, "pending");
  assert.strictEqual((await open(handler, token)).statusCode, 409);
});

test("[GitHub answered 5xx — a 502 WITH a response] unknown outcome: salt record and claim stay in place", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world({ createFailures: [answered(502)] });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const r1 = await open(handler, token);
  assert.strictEqual(r1.statusCode, 500);
  assert.deepStrictEqual(w.undos, [], "a 5xx can follow a created issue: nothing is undone");
  assert.ok(w.records.has(w.saltPuts[0]), "the salt record stays");
  assert.strictEqual(claims.claims.get(claimIdFor(token)).state, "pending", "the claim stays pending");
  assert.strictEqual((await open(handler, token)).statusCode, 409, "a retry is never a duplicate");
});

test("[unknown outcome response] the stuck message, never the error detail, and the page treats it as stuck", async () => {
  const claims = fakeClaims();
  const w = world({ createFailures: [Object.assign(new Error("internal secret detail Qzv"), { status: 500 })] });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const r = await open(handler, personToken());
  assert.strictEqual(r.statusCode, 500);
  assert.deepStrictEqual(r.body, { error: "adoption_outcome_unknown", message: STUCK_MESSAGE });
  assert.ok(!JSON.stringify(r.body).includes("Qzv"), "err.message never reaches the browser");
  const page = await confirmWithRetry(async () => ({ status: r.statusCode, json: r.body }), { sleep: async () => {} });
  assert.deepStrictEqual(page, { kind: "stuck" }, "the page shows the stuck message, not 'begin again'");
});

test("[reserved reference already has a salt record — 409] fail closed: loud log by reference, one PUT, no issue, claim released, the plain message", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world({ taken: ["UPD-2026-0001"] });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const logged = [];
  const realError = console.error;
  console.error = (...a) => { logged.push(a.join(" ")); };
  let r;
  try { r = await open(handler, token); } finally { console.error = realError; }
  assert.strictEqual(r.statusCode, 503);
  assert.deepStrictEqual(r.body, { error: "adoption_not_recorded", message: NOT_RECORDED_MESSAGE });
  assert.deepStrictEqual(w.saltPuts, ["UPD-2026-0001"], "exactly one PUT — no walk to the next number");
  assert.strictEqual(w.created.length, 0, "nothing public");
  assert.strictEqual(claims.claims.has(claimIdFor(token)), false, "claim released");
  assert.ok(logged.some((l) => l.startsWith("REFERENCE COLLISION: UPD-2026-0001 already has a salt record")), logged.join("\n"));
  assert.ok(!logged.join("\n").includes("Qzt"), "the log names the reference, never the adopter");
});

test("[finalise fails] the adoption stands; the claim stays pending, so a retry is 409, never a duplicate", async () => {
  const w = world();
  const claims = fakeClaims({ failFinalize: true });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references });
  const token = personToken();
  const first = await open(handler, token);
  assert.strictEqual(first.statusCode, 200, "the adoption was recorded");
  const again = await open(handler, token);
  assert.strictEqual(again.statusCode, 409);
  assert.strictEqual(w.created.length, 1);
});

test("[welcome sends] three in total, a fourth refused with the plain message; none before confirmation; none if the count cannot be checked", async () => {
  sent.length = 0;
  const w = world();
  const claims = fakeClaims();
  const token = personToken();
  const send = makeSendWelcomeHandler({ claims });
  const post = async () => { const r = res(); await send({ method: "POST", body: { token, reference: "UPD-2026-0001" } }, r); return r; };

  const early = await post();
  assert.strictEqual(early.statusCode, 409, "no send before the adoption is confirmed");

  await open(makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references }), token);
  sent.length = 0;
  for (let i = 0; i < 3; i++) assert.strictEqual((await post()).statusCode, 200);
  const fourth = await post();
  assert.strictEqual(fourth.statusCode, 429);
  assert.strictEqual(fourth.body.message, SEND_LIMIT_MESSAGE);
  assert.strictEqual(SEND_LIMIT_TEXT, SEND_LIMIT_MESSAGE);
  assert.strictEqual(sent.length, 3, "exactly three welcome emails");

  sent.length = 0;
  const down = makeSendWelcomeHandler({ claims: fakeClaims({ unavailable: true }) });
  const r = res();
  await down({ method: "POST", body: { token } }, r);
  assert.strictEqual(r.statusCode, 503);
  assert.strictEqual(sent.length, 0, "fail closed: nothing sent");
});

test("[welcome send, mail transport fails] 500 without the error detail", async () => {
  const claims = fakeClaims();
  const token = personToken();
  const w = world();
  await open(makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims, saltStore: w.saltStore, references: w.references }), token);
  // The stubbed transport's sendMail pushes to `sent`; make that throw so the
  // send fails the way a real SMTP error would.
  const original = sent.push;
  sent.push = () => { throw new Error("smtp secret detail Qzx"); };
  try {
    const r = res();
    await makeSendWelcomeHandler({ claims })({ method: "POST", body: { token, reference: "UPD-2026-0001" } }, r);
    assert.strictEqual(r.statusCode, 500);
    assert.deepStrictEqual(r.body, { error: "Could not send the welcome email." });
    assert.ok(!JSON.stringify(r.body).includes("Qzx"), "err.message never reaches the browser");
  } finally {
    sent.push = original;
  }
});

// ── The page ──

test("[page, stopped state] still in progress after the retries: stops, shows the message, never loops", async () => {
  let posts = 0;
  const sleeps = [];
  const out = await confirmWithRetry(async () => { posts += 1; return { status: 409, json: { error: "confirmation_in_progress" } }; },
    { sleep: async (ms) => { sleeps.push(ms); } });
  assert.deepStrictEqual(out, { kind: "stuck" });
  assert.strictEqual(posts, CONFIRM_RETRIES + 1, "a small fixed number of attempts");
  assert.strictEqual(sleeps.length, CONFIRM_RETRIES);
  assert.strictEqual(STUCK_MESSAGE, "Your confirmation is being recorded. If your welcome email has not arrived within an hour, write to human@primedirective.dev with the time you confirmed.");
  assert.ok(!/form|submit|again from/i.test(STUCK_MESSAGE), "no advice to submit the form again");
});

test("[page, in progress then done] retries, then succeeds", async () => {
  const answers = [409, 409, 200];
  const out = await confirmWithRetry(async () => {
    const s = answers.shift();
    return s === 200 ? { status: 200, json: { success: true, already_confirmed: true } } : { status: 409, json: { error: "confirmation_in_progress" } };
  }, { sleep: async () => {} });
  assert.strictEqual(out.kind, "success");
  assert.strictEqual(out.json.already_confirmed, true);
});

test("[page, erased] a void claim shows the erased text", async () => {
  const out = await confirmWithRetry(async () => ({ status: 410, json: { error: "adoption_erased" } }), { sleep: async () => {} });
  assert.deepStrictEqual(out, { kind: "erased" });
});

test("[page, second opening text] as approved", () => {
  assert.strictEqual(SECOND_OPENING_TEXT, "This adoption was confirmed earlier. Your salt was shown once, at that first confirmation, and is not shown again. If you kept it, it still proves this record is yours; if not, your preferences link in your welcome email still lets you manage your adoption.");
});

test("[issue number] recovered from a stored issue URL", () => {
  assert.strictEqual(issueNumberFrom("https://github.com/GitChainj/primedirective-dev/issues/42"), 42);
  assert.strictEqual(issueNumberFrom("https://example.invalid/x"), null);
});

// ── End to end against a real signing service ──

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;
// The real allocator refuses every reference until a counter is seeded. Seeded
// for the current UTC year, the year of the tokens these tests open.
async function seedService(origin) {
  const r = await fetch(`${origin}/reference-seed`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ year: YEAR, last: 0 }),
  });
  assert.strictEqual(r.status, 200, `seed: ${await r.text()}`);
}

test("[real service] the same link opened twice, and concurrently, creates exactly one adoption", { skip }, async (t) => {
  const svcWorld = makeWorld();
  const keyPath = path.join(svcWorld.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  svcWorld.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(svcWorld);
  t.after(async () => { await service.stop(); svcWorld.cleanup(); });
  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };

  await seedService(service.origin);

  const w = world();
  const handler = makeAdoptConfirmHandler({
    newOctokit: () => w.octokit,
    claims: serviceClaims(env),
    saltStore: { put: (a) => putAdopterSalt(a, env) },
    references: { allocate: (a) => allocateReference(a, env) },
  });
  const token = personToken(TODAY);
  const [a, b] = await Promise.all([open(handler, token), open(handler, token)]);
  const c = await open(handler, token);
  assert.ok([a, b].some((x) => x.statusCode === 200), `one opening succeeds (${a.statusCode}, ${b.statusCode})`);
  assert.strictEqual(c.statusCode, 200);
  assert.strictEqual(c.body.already_confirmed, true);
  assert.strictEqual(w.created.length, 1, "exactly one public issue");
  assert.strictEqual(c.body.salt, undefined);
});

test("[real service] GitHub refuses once with a 4xx: the salt write is undone at the service and the retry takes the next reference", { skip }, async (t) => {
  const svcWorld = makeWorld();
  const keyPath = path.join(svcWorld.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  svcWorld.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(svcWorld);
  t.after(async () => { await service.stop(); svcWorld.cleanup(); });
  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };

  await seedService(service.origin);

  const w = world({ createFailures: [answered(422)] });
  const puts = [];
  const undone = [];
  const handler = makeAdoptConfirmHandler({
    newOctokit: () => w.octokit,
    claims: serviceClaims(env),
    saltStore: {
      put: (a) => { puts.push(a.reference); return putAdopterSalt(a, env); },
      undo: async (ref) => { const u = await undoAdopterSalt(ref, env); undone.push(u); return u; },
    },
    references: { allocate: (a) => allocateReference(a, env) },
  });
  const token = personToken(TODAY);
  assert.strictEqual((await open(handler, token)).statusCode, 503);
  assert.strictEqual(undone.length, 1);
  assert.strictEqual(undone[0].ok, true, "the real undo removed the just-written record");
  const r2 = await open(handler, token);
  assert.strictEqual(r2.statusCode, 200, JSON.stringify(r2.body));
  assert.deepStrictEqual(puts, [`UPD-${YEAR}-0001`, `UPD-${YEAR}-0002`], "the real allocator gave the retry the next number");
  assert.strictEqual(r2.body.reference, `UPD-${YEAR}-0002`);
  assert.strictEqual(w.created.length, 1);
});
