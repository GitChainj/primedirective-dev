// Every adoption reference is taken from the signing service's allocator
// (upd-signing-service POST /reference) — on every path, after the single-use
// claim and the dedupe, before the salt PUT — and anything but a well-formed 201
// fails closed. Exercised through the real handlers and createAdoptionIssue
// with injected fakes, plus the client against a stubbed fetch. Every test
// names the branch it exercises.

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
nodemailer.createTransport = () => ({ sendMail: async () => ({ messageId: "test" }), verify: async () => true });

import { makeAdoptConfirmHandler, NOT_RECORDED_MESSAGE } from "../api/adopt-confirm.js";
import { makeAdoptHandler, NOTHING_PUBLISHED_MESSAGE } from "../api/adopt.js";
import * as core from "../api/_lib/adoptionCore.js";
import { createAdoptionIssue, ReferenceUnavailableError } from "../api/_lib/adoptionCore.js";
import { allocateReference } from "../api/_lib/referenceClient.js";
import { claimIdFor, claimIdForChallenge } from "../api/_lib/confirmClaim.js";
import { signToken } from "../api/_lib/adoptToken.js";
import { REFERENCE_PATTERN as NAME_PROXY_PATTERN } from "../api/adopter-name.js";
import { REFERENCE_PATTERN as PREFS_PROXY_PATTERN } from "../api/adopter-prefs.js";
import { isValidReferenceFormat } from "../api/generate-artifact.js";
import { sortByReference } from "../scripts/curate-ledger.mjs";
import {
  REFERENCE_PATTERN, parseReference, compareReferences, REFERENCE_GAP_NOTE,
} from "../src/lib/referenceOrder.js";
import { fakeClaims } from "./fake-claims.js";
import { fakeReferences } from "./fake-references.js";
import { fakeContacts } from "./fake-contacts.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const DID = "did:key:z6MkvSCK4oxt3C7wwBo5aK29eddR6PVvMtvtSKNJLwPJHdRZ";
const CONSENT = { granted: true, at: "2026-11-26T00:00:00Z", disclosureVersion: "consent-disclosure-1.3", identityClass: "public_name" };
const PERSON = { fullName: "Qzp Person", email: "p@example.org" };
const ORG = { organisationName: "Qzp Org", orgType: "unregistered", representativeName: "Qzp Rep", representativeRole: "Lead", email: "o@example.org", size: "2-10" };

// ── A world that records the order of everything that happens ──

function world({ counts = [0, 0, 0], countFails = false, dedupeMatch = null, refFail = null } = {}) {
  const events = [];
  const queries = [];
  const created = [];
  const saltPuts = [];
  let countCall = 0;
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) => {
      queries.push(q);
      if (q.includes("in:body")) {
        events.push("dedupe");
        return dedupeMatch ? { data: { total_count: 1, items: [dedupeMatch] } } : { data: { total_count: 0, items: [] } };
      }
      events.push("count");
      if (countFails) throw new Error("search unavailable");
      return { data: { total_count: counts[countCall++ % counts.length] } };
    } },
    issues: { create: async (args) => {
      events.push("create");
      created.push(args);
      return { data: { html_url: `https://github.com/example/repo/issues/${created.length}`, number: created.length } };
    } },
  };
  const base = fakeClaims();
  const claims = {
    ...base,
    claim: async (...a) => { events.push("claim"); return base.claim(...a); },
    release: async (...a) => { events.push("release"); return base.release(...a); },
  };
  return {
    events, queries, created, saltPuts, claims, octokit,
    references: fakeReferences({ events, fail: refFail }),
    contacts: fakeContacts({ events }),
    saltStore: {
      put: async (a) => { events.push("put"); saltPuts.push(a.reference); return { ok: true, status: 201, prefsKey: "a".repeat(64) }; },
      undo: async () => ({ ok: true, status: 204 }),
    },
  };
}
const milestones = (events) => events.filter((e) => ["claim", "dedupe", "allocate", "put", "contact", "create"].includes(e));

const res = () => ({ statusCode: null, body: null, headers: {}, setHeader() {}, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });

async function confirm(w, { path: p = "person", data = PERSON, date = "2026-11-26" } = {}) {
  const token = signToken({ path: p, date, tier: p === "organisation" ? "organisation" : "individual", data, consent: CONSENT });
  const handler = makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims: w.claims, saltStore: w.saltStore, contacts: w.contacts, references: w.references });
  const r = res();
  await handler({ method: "POST", body: { token } }, r);
  return { r, claimId: claimIdFor(token) };
}

let ip = 0;
const canon = (ch) => crypto.createHash("sha256").update(String(ch.mac)).digest("hex");
async function challenge(w, extra = {}) {
  const ch = { type: "adopt-pop-challenge", nonce: "n", did: DID, mac: crypto.randomBytes(8).toString("hex"), issued_at: new Date().toISOString() };
  const handler = makeAdoptHandler({
    newOctokit: () => w.octokit, claims: w.claims, saltStore: w.saltStore, contacts: w.contacts, references: w.references,
    verifyPossession: async ({ challenge: c }) => ({ ok: true, mac: canon(c) }),
  });
  const r = res();
  await handler({
    method: "POST", headers: { "x-forwarded-for": `10.6.${Math.floor(++ip / 200)}.${ip % 200}` }, socket: {},
    body: {
      path: "ai-system", affirmation: true, tier: "ai",
      consent: { granted: true, at: "2026-11-26T00:00:00.000Z", disclosureVersion: "consent-disclosure-1.3" },
      aiName: "Qzp Agent", platform: "Test", submissionType: "independent", briefStatement: "why",
      adopterDid: DID, challenge: ch, signature: "c2ln", ...extra,
    },
  }, r);
  return { r, claimId: claimIdForChallenge(canon(ch)) };
}

// ── Every path: after the claim, after the dedupe, before the salt PUT ──

test("[order, person] claim → dedupe → allocate → salt PUT → issue; the allocated reference is used", async () => {
  const w = world();
  const { r } = await confirm(w);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(milestones(w.events), ["claim", "dedupe", "allocate", "put", "create"]);
  assert.strictEqual(r.body.reference, "UPD-2026-0001");
  assert.deepStrictEqual(w.saltPuts, ["UPD-2026-0001"]);
});

test("[order, organisation] claim → dedupe → allocate → salt PUT → contact PUT → issue", async () => {
  const w = world();
  const { r } = await confirm(w, { path: "organisation", data: ORG });
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(milestones(w.events), ["claim", "dedupe", "allocate", "put", "contact", "create"]);
  assert.deepStrictEqual(w.contacts.puts.map((p) => p.reference), [r.body.reference], "the contact is stored under the same reference");
});

test("[order, ordinary AI] claim → dedupe → allocate → issue (no salt record)", async () => {
  const w = world();
  const { r } = await challenge(w);
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(milestones(w.events), ["claim", "dedupe", "allocate", "create"]);
  assert.match(r.body.reference, /^UPD-\d{4}-0001$/);
});

test("[order, single-individual AI] claim → dedupe → allocate → salt PUT → issue", async () => {
  const w = world();
  const { r } = await challenge(w, { servesSingleIndividual: true });
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  assert.deepStrictEqual(milestones(w.events), ["claim", "dedupe", "allocate", "put", "create"]);
});

test("[dedupe before allocation, ordinary AI] a genuine duplicate reuses its reference and reserves NOTHING", async () => {
  const data = { aiName: "Qzp Dedupe Agent", platform: "P", adopterDid: DID, submissionType: "independent", briefStatement: "S" };
  const first = world();
  await createAdoptionIssue(first.octokit, { path: "ai-system", data, adoptionDate: "2026-11-26" }, { references: first.references });
  const genuine = { number: 9, html_url: "https://github.com/example/repo/issues/9", body: first.created[0].body };
  const w = world({ dedupeMatch: genuine });
  const again = await createAdoptionIssue(w.octokit, { path: "ai-system", data, adoptionDate: "2026-11-26" }, { references: w.references });
  assert.strictEqual(again.reused, true);
  assert.strictEqual(again.reference, "UPD-2026-0001", "the existing reference");
  assert.strictEqual(w.references.calls.length, 0, "no reference reserved for a duplicate");
  assert.deepStrictEqual(w.events, ["dedupe"], "nothing after the dedupe: no count, no allocation, no issue");
});

// ── The floor ──

test("[floor, known] the year's search count across the three labels is sent as the floor", async () => {
  const w = world({ counts: [2, 3, 4] });
  await confirm(w);
  assert.deepStrictEqual(w.references.calls, [{ year: 2026, floor: 9 }]);
  assert.strictEqual(w.saltPuts[0], "UPD-2026-0010", "max(counter, floor) + 1");
});

test("[floor, unknown] a failed search sends NO floor — the key is absent, never 0 — and the adoption proceeds", async () => {
  const w = world({ countFails: true });
  const realError = console.error;
  console.error = () => {};
  let r;
  try { ({ r } = await confirm(w)); } finally { console.error = realError; }
  assert.strictEqual(r.statusCode, 200);
  assert.strictEqual(w.references.calls.length, 1);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(w.references.calls[0], "floor"), false, "floor absent");
  assert.deepStrictEqual(w.references.calls[0], { year: 2026 });
});

test("[floor, same year] a confirmation link from 31 December opened in January counts and asks for THAT year", async () => {
  const w = world({ counts: [1, 0, 0] });
  const { r } = await confirm(w, { date: "2026-12-31" });
  assert.strictEqual(r.statusCode, 200, JSON.stringify(r.body));
  const countQueries = w.queries.filter((q) => !q.includes("in:body"));
  assert.strictEqual(countQueries.length, 3);
  for (const q of countQueries) {
    assert.ok(q.includes("created:2026-01-01..2026-12-31"), q);
    assert.ok(!q.includes("2027"), `no later year is counted: ${q}`);
  }
  assert.deepStrictEqual(w.references.calls, [{ year: 2026, floor: 1 }]);
  assert.strictEqual(r.body.reference, "UPD-2026-0002");
});

// ── Fail closed: anything but a well-formed 201 ──

const REFUSALS = [
  ["unreachable", { ok: false, status: 0, reason: "network" }],
  ["timeout", { ok: false, status: 0, reason: "timeout" }],
  ["503 not seeded", { ok: false, status: 503, reason: "http_503", detail: "not seeded" }],
  ["503 floor too far above the counter", { ok: false, status: 503, reason: "http_503", detail: "floor too far above the counter" }],
  ["500", { ok: false, status: 500, reason: "http_500" }],
  ["malformed 201", { ok: false, status: 201, reason: "malformed" }],
];

for (const [label, fail] of REFUSALS) {
  test(`[fail closed, confirmation path, ${label}] nothing created, claim released, 503 with the existing wording`, async () => {
    const w = world({ refFail: fail });
    const realError = console.error;
    console.error = () => {};
    let out;
    try { out = await confirm(w); } finally { console.error = realError; }
    assert.strictEqual(out.r.statusCode, 503);
    assert.deepStrictEqual(out.r.body, { error: "adoption_not_recorded", message: NOT_RECORDED_MESSAGE });
    assert.ok(/nothing was published/.test(NOT_RECORDED_MESSAGE));
    assert.deepStrictEqual(w.saltPuts, [], "no salt PUT");
    assert.strictEqual(w.created.length, 0, "no issue");
    assert.ok(w.events.includes("release"), "claim released");
    assert.strictEqual(w.claims.claims.has(out.claimId), false);
  });

  for (const [aiLabel, extra] of [["ordinary AI", {}], ["single-individual AI", { servesSingleIndividual: true }]]) {
    test(`[fail closed, challenge path, ${aiLabel}, ${label}] nothing created, claim released, 503 "Nothing was published"`, async () => {
      const w = world({ refFail: fail });
      const realError = console.error;
      console.error = () => {};
      let out;
      try { out = await challenge(w, extra); } finally { console.error = realError; }
      assert.strictEqual(out.r.statusCode, 503);
      assert.deepStrictEqual(out.r.body, { error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
      assert.deepStrictEqual(w.saltPuts, []);
      assert.strictEqual(w.created.length, 0);
      assert.strictEqual(w.claims.claims.has(out.claimId), false, "claim released");
    });
  }
}

test("[fail closed] a refused reservation throws ReferenceUnavailableError before any write, logged without personal data", async () => {
  const w = world({ refFail: { ok: false, status: 503, reason: "http_503", detail: "not seeded" } });
  const logged = [];
  const realError = console.error;
  console.error = (...a) => { logged.push(a.join(" ")); };
  try {
    await assert.rejects(
      createAdoptionIssue(w.octokit, { path: "person", data: PERSON, adoptionDate: "2026-11-26" }, { saltStore: w.saltStore, references: w.references }),
      (e) => e instanceof ReferenceUnavailableError && e.detail === "not seeded",
    );
  } finally { console.error = realError; }
  assert.deepStrictEqual(w.saltPuts, []);
  assert.strictEqual(w.created.length, 0);
  assert.ok(logged.some((l) => l.includes("No adoption reference reserved for 2026") && l.includes("not seeded")));
  assert.ok(!logged.join("\n").includes("Qzp"), "no name in the log");
});

test("[fail closed, then retry] once the allocator answers, the released link creates exactly one adoption", async () => {
  const w = world({ refFail: { ok: false, status: 503, reason: "http_503", detail: "not seeded" } });
  const realError = console.error;
  console.error = () => {};
  const token = signToken({ path: "person", date: "2026-11-26", tier: "individual", data: PERSON, consent: CONSENT });
  const open = async (references) => {
    const r = res();
    await makeAdoptConfirmHandler({ newOctokit: () => w.octokit, claims: w.claims, saltStore: w.saltStore, references })({ method: "POST", body: { token } }, r);
    return r;
  };
  let first;
  try { first = await open(w.references); } finally { console.error = realError; }
  assert.strictEqual(first.statusCode, 503);
  const second = await open(fakeReferences());
  assert.strictEqual(second.statusCode, 200);
  assert.strictEqual(w.created.length, 1);
});

// ── The client ──

async function withFetch(impl, fn) {
  const real = global.fetch;
  const calls = [];
  global.fetch = async (url, opts) => { calls.push({ url, opts, body: opts && opts.body ? JSON.parse(opts.body) : undefined }); return impl(url, opts); };
  try { return await fn(calls); } finally { global.fetch = real; }
}
const ENV = { UPD_SIGNING_SERVICE_URL: "https://svc.example/", UPD_SIGNING_SERVICE_TOKEN: "tok" };
const reply = (status, body) => async () => ({ status, json: async () => body });

test("[client] a 201 with a well-formed reference for the year asked is the only success; the request carries the service token", async () => {
  await withFetch(reply(201, { reference: "UPD-2026-0008", year: 2026, serial: 8 }), async (calls) => {
    assert.deepStrictEqual(await allocateReference({ year: 2026, floor: 7 }, ENV), { ok: true, status: 201, reference: "UPD-2026-0008" });
    assert.strictEqual(calls[0].url, "https://svc.example/reference");
    assert.strictEqual(calls[0].opts.method, "POST");
    assert.strictEqual(calls[0].opts.headers.Authorization, "Bearer tok");
    assert.deepStrictEqual(calls[0].body, { year: 2026, floor: 7 });
  });
  await withFetch(reply(201, { reference: "UPD-2026-10000" }), async () => {
    assert.strictEqual((await allocateReference({ year: 2026 }, ENV)).reference, "UPD-2026-10000", "widens past 9999");
  });
});

test("[client, floor] absent when unknown — the key is never sent; a known 0 is sent as 0", async () => {
  await withFetch(reply(201, { reference: "UPD-2026-0001" }), async (calls) => {
    await allocateReference({ year: 2026 }, ENV);
    await allocateReference({ year: 2026, floor: undefined }, ENV);
    await allocateReference({ year: 2026, floor: 0 }, ENV);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(calls[0].body, "floor"), false);
    assert.strictEqual(Object.prototype.hasOwnProperty.call(calls[1].body, "floor"), false);
    assert.deepStrictEqual(calls[2].body, { year: 2026, floor: 0 });
  });
});

test("[client, refusals] unreachable, timeout, 503 (both service errors), 500 and malformed 201s all refuse; never throws", async () => {
  const cases = [
    [async () => { throw new TypeError("fetch failed"); }, { ok: false, status: 0, reason: "network" }],
    [async () => { throw Object.assign(new Error("t"), { name: "TimeoutError" }); }, { ok: false, status: 0, reason: "timeout" }],
    [reply(503, { error: "not seeded" }), { ok: false, status: 503, reason: "http_503", detail: "not seeded" }],
    [reply(503, { error: "floor too far above the counter" }), { ok: false, status: 503, reason: "http_503", detail: "floor too far above the counter" }],
    [reply(500, { error: "internal error" }), { ok: false, status: 500, reason: "http_500", detail: "internal error" }],
    [reply(201, {}), { ok: false, status: 201, reason: "malformed" }],
    [reply(201, { reference: "UPD-2026-999" }), { ok: false, status: 201, reason: "malformed" }],
    [reply(201, { reference: "UPD-2026-T1764000000" }), { ok: false, status: 201, reason: "malformed" }],
    [reply(201, { reference: "UPD-2025-0001" }), { ok: false, status: 201, reason: "malformed" }],
  ];
  for (const [impl, expected] of cases) {
    await withFetch(impl, async () => {
      assert.deepStrictEqual(await allocateReference({ year: 2026 }, ENV), expected, JSON.stringify(expected));
    });
  }
  await withFetch(reply(201, { reference: "UPD-2026-0001" }), async (calls) => {
    assert.deepStrictEqual(await allocateReference({ year: 2026 }, {}), { ok: false, status: 0, reason: "not_configured" });
    assert.strictEqual(calls.length, 0, "not configured: no request");
  });
});

// ── Retired ──

test("[retired] no count-derived reference, no timestamp minting, no walk to the next number — in code or exports", () => {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|jsx|mjs)$/.test(e.name)) files.push(rel);
    }
  };
  for (const d of ["api", "src", "scripts"]) walk(d);
  assert.ok(files.length > 20);
  for (const f of files) {
    const src = read(f);
    for (const name of ["deriveReference", "REFERENCE_ATTEMPTS", "nextReference", "countAdoptionsThisYear"]) {
      assert.ok(!src.includes(name), `${f} still mentions ${name}`);
    }
    assert.ok(!/UPD-\$\{[^}]+\}-T\$\{/.test(src), `${f} still mints a timestamp-form reference`);
  }
  for (const name of ["deriveReference", "REFERENCE_ATTEMPTS", "nextReference"]) assert.ok(!(name in core), `${name} is not exported`);
});

// ── One pattern, five importers ──

test("[patterns] the shared pattern is a four-digit MINIMUM, still reads the legacy T form, and every copy is gone", () => {
  for (const ok of ["UPD-2026-0001", "UPD-2026-9999", "UPD-2026-10000", "UPD-2026-1234567", "UPD-2026-T1764000000"]) {
    assert.ok(REFERENCE_PATTERN.test(ok), ok);
    assert.ok(isValidReferenceFormat(ok), `generate-artifact: ${ok}`);
  }
  for (const bad of ["UPD-2026-999", "UPD-26-0001", "UPD-2026-T", "upd-2026-0001"]) {
    assert.ok(!REFERENCE_PATTERN.test(bad), bad);
    assert.ok(!isValidReferenceFormat(bad), `generate-artifact: ${bad}`);
  }
  assert.strictEqual(NAME_PROXY_PATTERN, REFERENCE_PATTERN, "api/adopter-name.js re-exports the shared pattern");
  assert.strictEqual(PREFS_PROXY_PATTERN, REFERENCE_PATTERN, "api/adopter-prefs.js re-exports the shared pattern");
  for (const f of ["api/adopter-name.js", "api/adopter-prefs.js", "api/verify-challenge.js", "api/generate-artifact.js", "scripts/curate-ledger.mjs"]) {
    const src = read(f);
    assert.match(src, /from "\.\.\/src\/lib\/referenceOrder\.js"/, `${f} imports the shared pattern`);
    assert.ok(!/\/\^UPD-\\d\{4\}/.test(src), `${f} keeps no copy of the pattern`);
  }
  // The verify page: the sixth copy, now the shared pattern too.
  const portal = read("src", "wiki", "ConsciencePortal.jsx");
  assert.match(portal, /import \{ REFERENCE_PATTERN \} from "\.\.\/lib\/referenceOrder\.js";/, "ConsciencePortal imports the shared pattern");
  assert.ok(!/\/\^UPD-\\d\{4\}/.test(portal), "ConsciencePortal keeps no copy of the pattern");
});

test("[generate-artifact] the format error names an example reference", () => {
  const src = read("api", "generate-artifact.js");
  assert.ok(src.includes(`"Invalid reference format. Expected a reference such as UPD-2026-0001."`));
  assert.ok(!src.includes("Expected UPD-YYYY-NNNN"));
});

// ── Order ──

test("[compareReferences] year, then serial as a number; T form after numbered; malformed last", () => {
  const sorted = [
    "UPD-2027-0001", "UPD-2026-T1764000000", "UPD-2026-10000", "UPD-2026-0010", "UPD-2026-1234567",
    "UPD-2026-9999", "UPD-2026-0009", "UPD-2026-T5", "nonsense",
  ].sort(compareReferences);
  assert.deepStrictEqual(sorted, [
    "UPD-2026-0009", "UPD-2026-0010", "UPD-2026-9999", "UPD-2026-10000", "UPD-2026-1234567",
    "UPD-2026-T5", "UPD-2026-T1764000000", "UPD-2027-0001", "nonsense",
  ]);
  assert.deepStrictEqual(parseReference("UPD-2026-10000"), { year: 2026, serial: 10000, t: false });
  assert.deepStrictEqual(parseReference("UPD-2026-T5"), { year: 2026, serial: 5, t: true });
  assert.strictEqual(parseReference("UPD-2026-999"), null);
});

test("[curator] the ledger rows come out in reference order — 10000 after 9999, not before it", () => {
  const rows = ["UPD-2026-10000", "UPD-2026-0002", "UPD-2026-9999", "UPD-2026-T1764000000", "UPD-2026-0001"].map((reference) => ({ reference }));
  assert.deepStrictEqual(sortByReference(rows).map((r) => r.reference),
    ["UPD-2026-0001", "UPD-2026-0002", "UPD-2026-9999", "UPD-2026-10000", "UPD-2026-T1764000000"]);
  assert.match(read("scripts", "curate-ledger.mjs"), /const adoptions = sortByReference\(/, "main() uses it");
});

// ── The gap sentence ──

test("[gap note] the approved sentence, rendered by the ledger page from the one shared constant", () => {
  assert.strictEqual(REFERENCE_GAP_NOTE,
    "Reference numbers are issued in order. A number can be skipped when an adoption is started but not completed, so a gap in the sequence does not mean a record is missing.");
  const ledger = read("src", "wiki", "WikiLedger.jsx");
  assert.match(ledger, /import \{ REFERENCE_GAP_NOTE \} from "\.\.\/lib\/referenceOrder\.js";/);
  assert.match(ledger, /<p className="lg-foot-note">\{REFERENCE_GAP_NOTE\}<\/p>/);
  assert.ok(!ledger.includes("Reference numbers are issued in order"), "not retyped");
});
