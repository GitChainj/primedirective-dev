// The adoption's private contact — an AI's operator, or an organisation's
// representative — is sealed at the signing service for the Steward alone
// (legitimate interests, with notice), BEFORE the public issue exists, and
// nowhere else: not the public issue, not the consent record. The Steward's
// verification email carries only what verification needs — for a registered
// organisation, the registry link and the business number (decided 2026-12-06);
// never the organisation's name, the representative or their email. Exercised
// through the real createAdoptionIssue and the
// real handlers with injected fakes, the client against a stubbed fetch, and end
// to end against a real signing service. Every test names the branch it exercises.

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
const sentMail = [];
nodemailer.createTransport = () => ({ sendMail: async (m) => { sentMail.push(m); return { messageId: "test" }; }, verify: async () => true });

import {
  createAdoptionIssue, adoptionContactFor, validate, IssueNotCreatedError,
} from "../api/_lib/adoptionCore.js";
import {
  putAdoptionContact, undoAdoptionContact, AdoptionContactUnavailableError,
} from "../api/_lib/saltStoreClient.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import {
  consentRecordHtml, stewardVerificationHtml, stewardVerificationSubject, sendStewardEmail,
} from "../api/_lib/email.js";
import { makeAdoptConfirmHandler, NOT_RECORDED_MESSAGE } from "../api/adopt-confirm.js";
import { makeAdoptHandler, NOTHING_PUBLISHED_MESSAGE } from "../api/adopt.js";
import { claimIdFor, claimIdForChallenge } from "../api/_lib/confirmClaim.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { expiresFromDate } from "../src/lib/adoptionTerm.js";
import { PRIVATE_HINTS } from "../src/lib/privateFieldHints.js";
import { fakeReferences } from "./fake-references.js";
import { fakeContacts } from "./fake-contacts.js";
import { fakeClaims } from "./fake-claims.js";
import { haveService, makeWorld, startService, SERVICE_TOKEN, STEWARD_TOKEN, SERVICE_DIR } from "./attestation-harness.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const DATE = "2026-11-30";
const DID = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
const CONSENT = { granted: true, at: "2026-11-30T00:00:00Z", disclosureVersion: "consent-disclosure-1.3", identityClass: "organizational" };

const OPERATOR = { stewardName: "  Qzk Operator Person  ", stewardEmail: " qzk.operator@example.org " };
const AI_STEWARD = {
  aiName: "Qzk Agent", platform: "Test Platform", adopterDid: DID, submissionType: "steward", ...OPERATOR, ageConfirmed: true,
};
const AI_INDEPENDENT = { aiName: "Qzk Solo", platform: "Test Platform", adopterDid: DID, submissionType: "independent", briefStatement: "why" };
const ORG_REGISTERED = {
  organisationName: "Qzk Organisation Ltd", orgType: "registered-company", country: "United Kingdom",
  businessNumber: " QZK-1234 ", representativeName: " Qzk Representative ", representativeRole: "Director",
  email: " qzk.rep@example.org ", size: "2-10",
  platformRuleDeclared: true, // §5.3: required of a registered organisation
  ageConfirmed: true,
};
const ORG_UNREGISTERED = {
  organisationName: "Qzk Circle", orgType: "unregistered", businessNumber: "IGNORED-1",
  representativeName: "Qzk Convenor", representativeRole: "Convenor", email: "qzk.circle@example.org", size: "2-10",
  ageConfirmed: true,
};
const SECRETS = ["Qzk Operator Person", "qzk.operator@example.org", "Qzk Representative", "qzk.rep@example.org", "QZK-1234", "Qzk Organisation Ltd"];

function fakeOctokit({ events = [], createStatus = null } = {}) {
  const created = [];
  return {
    created,
    search: { issuesAndPullRequests: async ({ q }) => (q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } }) },
    issues: { create: async (args) => {
      events.push("create");
      if (createStatus) throw Object.assign(new Error(`HTTP ${createStatus}`), { status: createStatus, response: createStatus < 500 ? { status: createStatus } : undefined });
      created.push(args);
      return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
    } },
  };
}
function fakeSalt({ events = [], undoFail = null } = {}) {
  const undos = [];
  return {
    undos,
    put: async () => { events.push("put"); return { ok: true, status: 201, prefsKey: "a".repeat(64) }; },
    undo: async (ref) => { events.push("salt-undo"); undos.push(ref); return undoFail || { ok: true, status: 204 }; },
  };
}
function captureErrors(fn) {
  const lines = [];
  const orig = console.error;
  console.error = (...a) => { lines.push(a.join(" ")); };
  return Promise.resolve().then(fn).finally(() => { console.error = orig; }).then((v) => ({ v, lines }), (e) => { throw Object.assign(e, { lines }); });
}

// ── What is stored ──

test("[content, operator] name and email, trimmed; either alone; nothing when neither is given", () => {
  assert.deepStrictEqual(adoptionContactFor("ai-system", AI_STEWARD), {
    kind: "operator", fields: { name: "Qzk Operator Person", email: "qzk.operator@example.org" },
  });
  assert.deepStrictEqual(adoptionContactFor("ai-system", { ...AI_INDEPENDENT, stewardName: "Qzk N" }).fields, { name: "Qzk N" });
  assert.deepStrictEqual(adoptionContactFor("ai-system", { ...AI_INDEPENDENT, stewardEmail: "e@example.org" }).fields, { email: "e@example.org" });
  assert.strictEqual(adoptionContactFor("ai-system", { ...AI_INDEPENDENT, stewardName: " ", stewardEmail: "" }), null);
  assert.strictEqual(adoptionContactFor("ai-system", AI_INDEPENDENT), null);
  assert.strictEqual(adoptionContactFor("person", { fullName: "X", email: "x@example.org" }), null, "a person adoption has no contact");
});

test("[content, organisation] registered: representative, email, type, country, business number, registry — never the organisation's name", () => {
  const c = adoptionContactFor("organisation", ORG_REGISTERED);
  assert.strictEqual(c.kind, "organisation");
  assert.deepStrictEqual(Object.keys(c.fields).sort(), ["business_number", "country", "email", "name", "org_type", "registry_label", "registry_url"]);
  assert.strictEqual(c.fields.name, "Qzk Representative");
  assert.strictEqual(c.fields.email, "qzk.rep@example.org");
  assert.strictEqual(c.fields.business_number, "QZK-1234");
  assert.strictEqual(c.fields.org_type, "Registered company / corporation");
  assert.strictEqual(c.fields.country, "United Kingdom");
  assert.strictEqual(c.fields.registry_label, "United Kingdom");
  assert.match(c.fields.registry_url, /^https:\/\//);
  assert.ok(!JSON.stringify(c).includes("Qzk Organisation Ltd"), "the organisation's own name stays in the salt record");
});

test("[content, organisation] a US registration carries its state in the country and registry label", () => {
  const c = adoptionContactFor("organisation", { ...ORG_REGISTERED, country: "United States", usState: "Delaware" });
  assert.strictEqual(c.fields.country, "United States — Delaware");
  assert.strictEqual(c.fields.registry_label, "United States — Delaware");
});

test("[content, organisation] unregistered: representative, email and type only — no business number or registry, whatever is passed", () => {
  const c = adoptionContactFor("organisation", ORG_UNREGISTERED);
  assert.deepStrictEqual(c, { kind: "organisation", fields: { name: "Qzk Convenor", email: "qzk.circle@example.org", org_type: "Unregistered association or group" } });
});

// ── Order and fail-closed, through createAdoptionIssue ──

const run = (p, data, { events = [], contacts, saltStore, createStatus } = {}) => {
  const octokit = fakeOctokit({ events, createStatus });
  const refs = fakeReferences({ events });
  return {
    octokit,
    promise: createAdoptionIssue(octokit, { path: p, data, adoptionDate: DATE }, {
      saltStore: saltStore || fakeSalt({ events }), contacts: contacts || fakeContacts({ events }), references: refs,
    }),
  };
};
const milestones = (e) => e.filter((x) => ["allocate", "put", "contact", "create"].includes(x));

test("[order, ordinary AI with an operator] allocate → contact → issue; stored with the adoption term's end", async () => {
  const events = [];
  const contacts = fakeContacts({ events });
  const { promise } = run("ai-system", AI_STEWARD, { events, contacts });
  const result = await promise;
  assert.deepStrictEqual(milestones(events), ["allocate", "contact", "create"]);
  assert.deepStrictEqual(contacts.puts, [{
    reference: result.reference, kind: "operator", expires: expiresFromDate(DATE),
    fields: { name: "Qzk Operator Person", email: "qzk.operator@example.org" },
  }]);
});

test("[order, single-individual AI with an operator] allocate → salt → contact → issue", async () => {
  const events = [];
  const { promise } = run("ai-system", { ...AI_STEWARD, servesSingleIndividual: true }, { events });
  await promise;
  assert.deepStrictEqual(milestones(events), ["allocate", "put", "contact", "create"]);
});

test("[order, organisation, registered and unregistered] allocate → salt → contact → issue", async () => {
  for (const data of [ORG_REGISTERED, ORG_UNREGISTERED]) {
    const events = [];
    const { promise } = run("organisation", data, { events });
    await promise;
    assert.deepStrictEqual(milestones(events), ["allocate", "put", "contact", "create"], data.orgType);
  }
});

test("[no operator] an independent AI that names no operator makes no contact call", async () => {
  const events = [];
  const contacts = fakeContacts({ events });
  await run("ai-system", AI_INDEPENDENT, { events, contacts }).promise;
  assert.strictEqual(contacts.puts.length, 0);
  assert.deepStrictEqual(milestones(events), ["allocate", "create"]);
});

for (const fail of [
  { ok: false, status: 503, reason: "http_503" },
  { ok: false, status: 0, reason: "not_configured" },
  { ok: false, status: 0, reason: "timeout" },
  { ok: false, status: 400, reason: "http_400" },
]) {
  test(`[fail closed, ${fail.reason}] the contact store refuses: nothing published, the salt record undone`, async () => {
    for (const [p, data, saltWritten] of [
      ["organisation", ORG_REGISTERED, true],
      ["ai-system", { ...AI_STEWARD, servesSingleIndividual: true }, true],
      ["ai-system", AI_STEWARD, false],
    ]) {
      const events = [];
      const saltStore = fakeSalt({ events });
      const { octokit, promise } = run(p, data, { events, saltStore, contacts: fakeContacts({ events, fail }) });
      await assert.rejects(promise, (e) => e instanceof AdoptionContactUnavailableError && e.status === fail.status);
      assert.strictEqual(octokit.created.length, 0, "no issue");
      assert.ok(!events.includes("create"));
      assert.deepStrictEqual(saltStore.undos.length, saltWritten ? 1 : 0, `${p}: the salt record is undone exactly when one was written`);
    }
  });
}

test("[fail closed, 409] a contact collision is logged by reference only", async () => {
  const contacts = fakeContacts();
  const { promise } = run("organisation", ORG_REGISTERED, { contacts });
  const first = await promise;
  // The same reference again (a counter restored too low): the fake allocator is
  // fresh, so it issues the same number.
  const again = run("organisation", ORG_REGISTERED, { contacts });
  const err = await captureErrors(() => again.promise).then(() => null, (e) => e);
  assert.ok(err instanceof AdoptionContactUnavailableError && err.status === 409);
  const line = err.lines.find((l) => l.includes("CONTACT COLLISION"));
  assert.ok(line && line.includes(first.reference));
  for (const s of SECRETS) assert.ok(!err.lines.join("\n").includes(s), "no contact detail in the log");
});

test("[fail closed] when the salt record cannot be undone either, both are logged and nothing is published", async () => {
  const saltStore = fakeSalt({ undoFail: { ok: false, status: 409, reason: "http_409" } });
  const { octokit, promise } = run("organisation", ORG_REGISTERED, { saltStore, contacts: fakeContacts({ fail: { ok: false, status: 503, reason: "http_503" } }) });
  const err = await captureErrors(() => promise).then(() => null, (e) => e);
  assert.ok(err instanceof AdoptionContactUnavailableError);
  assert.ok(err.lines.some((l) => /Salt record for UPD-\d{4}-\d{4,} could not be undone after the contact store refused \(http_409\)/.test(l)));
  assert.strictEqual(octokit.created.length, 0);
});

test("[GitHub 4xx] the salt record AND the contact are undone; a 5xx (unknown outcome) undoes neither", async () => {
  const events = [];
  const saltStore = fakeSalt({ events });
  const contacts = fakeContacts({ events });
  await assert.rejects(run("organisation", ORG_REGISTERED, { events, saltStore, contacts, createStatus: 422 }).promise, IssueNotCreatedError);
  assert.strictEqual(saltStore.undos.length, 1);
  assert.strictEqual(contacts.undos.length, 1);
  assert.strictEqual(contacts.stored.size, 0);

  const ai = fakeContacts();
  await assert.rejects(run("ai-system", AI_STEWARD, { contacts: ai, createStatus: 403 }).promise, IssueNotCreatedError);
  assert.strictEqual(ai.undos.length, 1, "an ordinary AI's operator contact is undone too");

  const s5 = fakeSalt();
  const c5 = fakeContacts();
  await assert.rejects(run("organisation", ORG_REGISTERED, { saltStore: s5, contacts: c5, createStatus: 502 }).promise, (e) => !(e instanceof IssueNotCreatedError));
  assert.deepStrictEqual([s5.undos.length, c5.undos.length], [0, 0], "an issue may exist: nothing is undone");
});

test("[GitHub 4xx] a contact that cannot be undone is logged by reference, and the error is still not-created", async () => {
  const contacts = fakeContacts({ undoFail: { ok: false, status: 409, reason: "http_409" } });
  const err = await captureErrors(() => run("ai-system", AI_STEWARD, { contacts, createStatus: 422 }).promise).then(() => null, (e) => e);
  assert.ok(err instanceof IssueNotCreatedError);
  assert.ok(err.lines.some((l) => /Contact for UPD-\d{4}-\d{4,} could not be undone after GitHub refused the issue \(http_409\)/.test(l)));
});

// ── The handlers: the claim is released and the answer is the existing 503 ──

const res = () => ({ statusCode: null, body: null, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });

test("[confirm handler] a refused organisation contact releases the claim and answers the existing 503", async () => {
  const claims = fakeClaims();
  const token = signToken({ path: "organisation", date: DATE, tier: "organisation", data: ORG_REGISTERED, consent: CONSENT });
  const handler = makeAdoptConfirmHandler({
    newOctokit: () => fakeOctokit(), claims, saltStore: fakeSalt(), references: fakeReferences(),
    contacts: fakeContacts({ fail: { ok: false, status: 503, reason: "http_503" } }),
  });
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  assert.deepStrictEqual([r.statusCode, r.body], [503, { error: "adoption_not_recorded", message: NOT_RECORDED_MESSAGE }]);
  assert.ok(claims.calls.includes("release"), "the claim is released so the same link works again");
  assert.ok(claimIdFor(token));
});

let ip = 0;
test("[adopt handler] a refused operator contact releases the challenge claim and answers the existing 503", async () => {
  const claims = fakeClaims();
  const ch = { type: "adopt-pop-challenge", nonce: "n", did: DID, mac: crypto.randomBytes(8).toString("hex"), issued_at: new Date().toISOString() };
  const canon = crypto.createHash("sha256").update(String(ch.mac)).digest("hex");
  const handler = makeAdoptHandler({
    newOctokit: () => fakeOctokit(), claims, saltStore: fakeSalt(), references: fakeReferences(),
    contacts: fakeContacts({ fail: { ok: false, status: 0, reason: "timeout" } }),
    verifyPossession: async () => ({ ok: true, mac: canon }),
  });
  const r = res();
  await handler({
    method: "POST", headers: { "x-forwarded-for": `10.9.0.${++ip}` }, socket: {},
    body: { path: "ai-system", affirmation: true, tier: "ai", consent: CONSENT, ...AI_STEWARD, challenge: ch, signature: "c2ln" },
  }, r);
  assert.deepStrictEqual([r.statusCode, r.body], [503, { error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE }]);
  assert.ok(claims.calls.includes("release"));
  assert.ok(claimIdForChallenge(canon));
});

test("[confirm handler, registered organisation] the Steward notice gets the reference, the issue link and the registry details — no name or contact", async () => {
  const notices = [];
  const contacts = fakeContacts();
  const token = signToken({ path: "organisation", date: DATE, tier: "organisation", data: ORG_REGISTERED, consent: CONSENT });
  const handler = makeAdoptConfirmHandler({
    newOctokit: () => fakeOctokit(), claims: fakeClaims(), saltStore: fakeSalt(), references: fakeReferences(), contacts,
    sendSteward: async (a) => { notices.push(a); },
  });
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(notices, [{
    reference: r.body.reference,
    issueUrl: "https://github.com/example/repo/issues/1",
    registry: {
      registryLabel: "United Kingdom",
      registryUrl: "https://find-and-update.company-information.service.gov.uk",
      businessNumber: "QZK-1234",
      platformRuleDeclared: true,
    },
  }]);
  for (const s of ["Qzk Organisation Ltd", "Qzk Representative", "qzk.rep@example.org"]) {
    assert.ok(!JSON.stringify(notices).includes(s), `the notice never carries ${s}`);
  }
  assert.strictEqual(contacts.puts.length, 1);
});

// ── Nothing in a mailbox ──

test("[steward notice, no registry details passed] reference, the awaits-verification line and the issue link — no name, number, email, registry or reply-to", async () => {
  const ref = "UPD-2026-0042";
  const issueUrl = "https://github.com/example/repo/issues/42";
  const html = stewardVerificationHtml({ reference: ref, issueUrl });
  assert.strictEqual(stewardVerificationSubject(ref), `Verify organisation adoption — ${ref}`);
  assert.ok(html.includes(ref) && html.includes(issueUrl));
  assert.ok(html.includes("An organisation adoption awaits verification."));
  assert.ok(html.includes(`upd-signing-service adoption-contact ${ref}`));
  // (The words "the registry check" name the CLI's purpose; no registry LINK.)
  assert.ok(!/href="(?!https:\/\/github\.com\/example\/repo\/issues\/42")/.test(html.replace(/href="https:\/\/primedirective\.dev"/g, "")), "the only link in the body is the issue");
  for (const s of [...SECRETS, "registry search", "Registry:", "Representative", "Business number", "Contact email", "Country of registration"]) {
    assert.ok(!html.includes(s), `notice must not carry ${s}`);
  }
  sentMail.length = 0;
  await sendStewardEmail({ reference: ref, issueUrl, adopterName: "Qzk Organisation Ltd", email: "qzk.rep@example.org" });
  assert.strictEqual(sentMail.length, 1);
  assert.ok(!("replyTo" in sentMail[0]) || sentMail[0].replyTo === undefined, "no reply-to");
  for (const s of SECRETS) assert.ok(!JSON.stringify(sentMail[0]).includes(s), "extra arguments are ignored");
});

test("[consent record] no contact on any path, whatever a caller passes", () => {
  for (const p of ["ai-system", "organisation", "person"]) {
    const html = consentRecordHtml({
      reference: "UPD-2026-0043", path: p, adopterName: p === "ai-system" ? "Qzk Agent" : undefined,
      operatorName: "Qzk Operator Person", representativeName: "Qzk Representative", email: "qzk.rep@example.org",
      consent: CONSENT,
    });
    for (const s of SECRETS) assert.ok(!html.includes(s), `${p}: ${s}`);
  }
  assert.ok(!read("api", "adopt.js").includes("operatorName"), "adopt.js passes no operator to the consent record");
  assert.ok(!read("api", "adopt-confirm.js").includes("registryLink"), "adopt-confirm.js builds no registry link for a mailbox");
});

// ── Validation: storable before anything is sent ──

test("[validation] the four messages, at their boundaries", () => {
  const ai = (extra) => validate("ai-system", { ...AI_STEWARD, challenge: { nonce: "x" }, signature: "x", ...extra });
  const org = (extra) => validate("organisation", { ...ORG_UNREGISTERED, ...extra });
  assert.strictEqual(ai({}), null);
  assert.strictEqual(ai({ stewardName: "x".repeat(200) }), null);
  assert.strictEqual(ai({ stewardName: "x".repeat(201) }), "Operator name must be 200 characters or fewer");
  assert.strictEqual(ai({ stewardEmail: "not-an-address" }), "Operator email must be a valid email address");
  assert.strictEqual(ai({ stewardEmail: `${"a".repeat(250)}@b.co` }), "Operator email must be a valid email address");
  // Optional on the independent path, but checked when given.
  const ind = (extra) => validate("ai-system", { ...AI_INDEPENDENT, challenge: { nonce: "x" }, signature: "x", ...extra });
  assert.strictEqual(ind({}), null);
  assert.strictEqual(ind({ stewardEmail: "" }), null);
  assert.strictEqual(ind({ stewardEmail: "nope" }), "Operator email must be a valid email address");
  assert.strictEqual(org({}), null);
  assert.strictEqual(org({ representativeName: "y".repeat(201) }), "Representative name must be 200 characters or fewer");
  assert.strictEqual(org({ email: "o@localhost" }), "Email must be a valid email address");
  // The service's limits on the organisation contact: business number 100,
  // country 200 (the typed-in "Other" country, folded into `country` by the form).
  const reg = (extra) => validate("organisation", { ...ORG_REGISTERED, ...extra });
  assert.strictEqual(reg({}), null);
  assert.strictEqual(reg({ businessNumber: "9".repeat(100) }), null);
  assert.strictEqual(reg({ businessNumber: "9".repeat(101) }), "Business number must be 100 characters or fewer");
  // §5.3: a registered organisation must declare the Platform Rule; an unregistered one is never asked.
  for (const v of [false, undefined, "true", 1]) {
    assert.strictEqual(reg({ platformRuleDeclared: v }), "The Platform Rule declaration is required", String(v));
  }
  assert.strictEqual(org({ platformRuleDeclared: undefined }), null, "an unregistered group is never asked");
  assert.strictEqual(org({ businessNumber: "9".repeat(101) }), null, "registered organisations only: an unregistered one never stores a number");
  assert.strictEqual(reg({ country: "C".repeat(200) }), null);
  assert.strictEqual(reg({ country: "C".repeat(201) }), "Country must be 200 characters or fewer");
  assert.strictEqual(org({ country: "C".repeat(200) }), null);
  assert.strictEqual(org({ country: "C".repeat(201) }), "Country must be 200 characters or fewer");
});

// ── The notice wording ──

test("[hints] the four approved notices, used by the form; the operator name hint is unchanged", () => {
  assert.deepStrictEqual(PRIVATE_HINTS, {
    operatorEmail: "Held privately and encrypted by the Foundation. Used only to contact the operator about this adoption. Not published.",
    orgRepresentativeName: "Held privately and encrypted by the Foundation. Used only to contact the organisation about this adoption. Not published.",
    orgEmail: "Held privately and encrypted by the Foundation. Used only to contact the organisation about this adoption, including anonymisation requests. Not published.",
    adopterEmail: "Used only for your confirmation and welcome emails, and kept only if you ask for reminders or updates. Not published.",
  });
  const jsx = read("src", "Adopt.jsx");
  for (const k of Object.keys(PRIVATE_HINTS)) assert.ok(jsx.includes(`{PRIVATE_HINTS.${k}}`), k);
  assert.ok(!jsx.includes("Used only for ledger contact and anonymisation requests."), "the old person/venture email hint is gone");
  assert.ok(!jsx.includes("Used only to contact the operator. Not published."), "the old operator email hint is gone");
  assert.ok(jsx.includes("Required when an operator submits. You are recorded privately as the party accountable for this AI's adoption."));
});

// ── The published contract (v1.2) ──

test("[contract v1.2+] version, date, and the privacy note and malformed message on both operator fields", () => {
  const c = JSON.parse(read("public", ".well-known", "ai-adoption-contract.json"));
  // Introduced in 1.2 and kept by every later version.
  const [major, minor] = c.contract_version.split(".").map(Number);
  assert.ok(major > 1 || (major === 1 && minor >= 2), `contract_version ${c.contract_version} is at least 1.2`);
  assert.match(c.updated, /^\d{4}-\d{2}-\d{2}$/);
  const steward = JSON.stringify(c).match(/"steward":\{"stewardName":(\{[^}]*\}),"stewardEmail":(\{[^}]*\})[,}]/);
  assert.ok(steward, "the steward conditional keeps its published field names");
  const [name, email] = [JSON.parse(steward[1]), JSON.parse(steward[2])];
  const NOTE = "Held privately and encrypted by the Foundation (legitimate interests, with notice); never published. Used only to contact the operator about this adoption.";
  assert.strictEqual(name.privacy, NOTE);
  assert.strictEqual(email.privacy, NOTE);
  // The documented messages are exactly what validate() emits.
  const base = { ...AI_STEWARD, challenge: { nonce: "x" }, signature: "x" };
  assert.strictEqual(name.error_if_malformed, validate("ai-system", { ...base, stewardName: "x".repeat(201) }));
  assert.strictEqual(email.error_if_malformed, validate("ai-system", { ...base, stewardEmail: "nope" }));
  assert.strictEqual(name.error_if_absent, "Operator name is required");
  assert.strictEqual(email.error_if_absent, "Operator email is required");
  assert.strictEqual(name.error_if_absent, validate("ai-system", { ...base, stewardName: "" }));
  assert.strictEqual(email.error_if_absent, validate("ai-system", { ...base, stewardEmail: "" }));
});

// ── The client, against a stubbed fetch ──

test("[client] PUT /adoption-contact with the service token; 201 is ok; anything else is a reason; not configured sends nothing", async () => {
  const env = { UPD_SIGNING_SERVICE_URL: "https://svc.test/", UPD_SIGNING_SERVICE_TOKEN: "svc-token" };
  const calls = [];
  const orig = globalThis.fetch;
  let status = 201;
  globalThis.fetch = async (url, opts) => { calls.push({ url, opts }); return { status }; };
  try {
    const req = { reference: "UPD-2026-0044", kind: "operator", expires: "2027-11-30", fields: { name: "N", email: "e@example.org" } };
    assert.deepStrictEqual(await putAdoptionContact(req, env), { ok: true, status: 201 });
    assert.strictEqual(calls[0].url, "https://svc.test/adoption-contact");
    assert.strictEqual(calls[0].opts.method, "PUT");
    assert.strictEqual(calls[0].opts.headers.Authorization, "Bearer svc-token");
    assert.deepStrictEqual(JSON.parse(calls[0].opts.body), { reference: "UPD-2026-0044", kind: "operator", expires: "2027-11-30", name: "N", email: "e@example.org" });
    status = 409;
    assert.deepStrictEqual(await putAdoptionContact(req, env), { ok: false, status: 409, reason: "http_409" });
    status = 204;
    assert.deepStrictEqual(await undoAdoptionContact("UPD-2026-0044", env), { ok: true, status: 204 });
    assert.strictEqual(calls[2].url, "https://svc.test/adoption-contact/UPD-2026-0044/undo");
    assert.strictEqual(calls[2].opts.method, "POST");
    const n = calls.length;
    assert.deepStrictEqual(await putAdoptionContact(req, {}), { ok: false, status: 0, reason: "not_configured" });
    assert.strictEqual(calls.length, n, "no fetch when not configured");
  } finally { globalThis.fetch = orig; }
});

// ── End to end against a real signing service ──

const skip = haveService() ? false : `no signing service at ${SERVICE_DIR} (set UPD_SIGNING_SERVICE_DIR)`;

test("[real service] an operator contact is stored, read by the Steward only, and erased with the adoption", { skip }, async (t) => {
  const world = makeWorld();
  const keyPath = path.join(world.dir, "salt-store.key");
  fs.writeFileSync(keyPath, crypto.randomBytes(32).toString("hex"), { mode: 0o600 });
  world.env.UPD_SALT_STORE_KEY = keyPath;
  const service = await startService(world);
  t.after(async () => { await service.stop(); world.cleanup(); });

  const env = { UPD_SIGNING_SERVICE_URL: service.origin, UPD_SIGNING_SERVICE_TOKEN: SERVICE_TOKEN };
  const today = new Date().toISOString().slice(0, 10);
  const year = Number(today.slice(0, 4));
  const seeded = await fetch(`${service.origin}/reference-seed`, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ year, last: 0 }),
  });
  assert.strictEqual(seeded.status, 200);

  const created = await createAdoptionIssue(fakeOctokit(), { path: "ai-system", data: AI_STEWARD, adoptionDate: today }, {
    references: { allocate: (a) => allocateReference(a, env) },
    contacts: { put: (a) => putAdoptionContact(a, env), undo: (r) => undoAdoptionContact(r, env) },
  });
  assert.strictEqual(created.reference, `UPD-${year}-0001`);

  const get = (token) => fetch(`${service.origin}/adoption-contact/${created.reference}`, { headers: { Authorization: `Bearer ${token}` } });
  assert.strictEqual((await get(SERVICE_TOKEN)).status, 401, "the site's own token cannot read it back");
  const read1 = await get(STEWARD_TOKEN);
  assert.strictEqual(read1.status, 200);
  assert.deepStrictEqual(await read1.json(), {
    reference: created.reference, kind: "operator", expires: expiresFromDate(today),
    name: "Qzk Operator Person", email: "qzk.operator@example.org",
  });

  const erased = await fetch(`${service.origin}/adopter-salt/${created.reference}`, {
    method: "DELETE",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${STEWARD_TOKEN}` },
    body: JSON.stringify({ reason: "erasure_request" }),
  });
  assert.strictEqual(erased.status, 200, "an ordinary AI with only its operator's contact can be erased");
  assert.strictEqual((await get(STEWARD_TOKEN)).status, 404);
});
