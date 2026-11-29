// "Let anyone check a name and salt against a commitment": the verify page's
// in-browser check, built on the same src/lib/adopterCommitment.js the adoption
// uses. Every test names the branch it exercises.

import test from "node:test";
import assert from "node:assert";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  adopterCommitmentBytes, commitAdopterName, checkNameAndSalt, parseSaltInput, normaliseAdopterName,
} from "../src/lib/adopterCommitment.js";
import { createAdoptionIssue } from "../api/_lib/adoptionCore.js";
import { CHECK_TEXT, CHECK_ANCHOR } from "../src/lib/nameSaltCheckText.js";
import { SALT_PANEL, nameSaltCheckUrl, saltPanelParagraph, SECOND_OPENING_TEXT } from "../src/lib/confirmPage.js";
import { confirmationEmailHtml } from "../api/_lib/email.js";
import { fakeReferences } from "./fake-references.js";
import { findByCommitment, findByReference } from "../src/lib/ledgerLookup.js";
import { parseIssue, orderedRow } from "../scripts/curate-ledger.mjs";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");

// Computed with the PREVIOUS (node:crypto createHash) implementation at d45c678,
// before this change, and pinned here: the Web Crypto implementation must give
// the identical value, or every published commitment would stop verifying.
const PINNED = [
  { name: "Zoë Qzp Example", salt: "00112233445566778899aabbccddeeff",
    commitment: "sha256-salted:125d106053a69363866489a7848f275e8d17f4ff8cd954d72395f86ad3f86538" },
  { name: "Qzp Org Ltd", salt: "ffeeddccbbaa99887766554433221100",
    commitment: "sha256-salted:29c29c38f41cdebc63098939851bcdbc5bcf9748d1f021785bf00d9c1ac70897" },
];

// The previous implementation's digest, reproduced with node:crypto over the
// same bytes, for the cross-check below.
const nodeDigest = (bytes) => "sha256-salted:" + crypto.createHash("sha256").update(bytes).digest("hex");

// ── The same value as before ──

test("[pinned] the Web Crypto code gives the identical commitment the node:crypto code gave", async () => {
  for (const p of PINNED) {
    assert.strictEqual(await commitAdopterName(p.name, p.salt), p.commitment, p.name);
    assert.deepStrictEqual(await checkNameAndSalt({ name: p.name, salt: p.salt, commitment: p.commitment }), { result: "match" });
  }
});

test("[pinned] Web Crypto and node:crypto agree over the same recipe bytes, for many names and salts", async () => {
  for (let i = 0; i < 200; i++) {
    const salt = crypto.randomBytes(16);
    const name = `  Qzp ${crypto.randomBytes(6).toString("base64")} é ${i}  `;
    assert.strictEqual(await commitAdopterName(name, salt), nodeDigest(adopterCommitmentBytes(name, salt)));
  }
});

// ── A real adoption, then the check ──

async function adopt(fullName, references = fakeReferences()) {
  let putArgs = null;
  const created = [];
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) => q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } } },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: "https://example.invalid/i/1", number: 1 } }; } },
  };
  const saltStore = { put: async (a) => { putArgs = a; return { ok: true, status: 201 }; } };
  const r = await createAdoptionIssue(octokit, { path: "person", data: { fullName, email: "p@example.org" }, adoptionDate: "2026-11-28" },
    { saltStore, references });
  return { reference: r.reference, salt: r.saltHex, commitment: r.adopterCommitment, stored: putArgs };
}

test("[match] the name and salt from a real adoption match its published commitment", async () => {
  const a = await adopt("Qzp Matched Person");
  assert.match(a.salt, /^[0-9a-f]{32}$/, "the salt as the confirmation page shows it");
  assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Matched Person", salt: a.salt, commitment: a.commitment }), { result: "match" });
});

test("[no match] one changed character, a different salt, or another reference's commitment each fail", async () => {
  const references = fakeReferences();
  const a = await adopt("Qzp Matched Person", references);
  const b = await adopt("Qzp Matched Person", references);
  const no = { result: "no_match" };
  for (const name of ["Qzp Matched Persom", "qzp Matched Person", "Qzp Matched Persón", "Qzp Matched  Person", "Qzp MatchedPerson"]) {
    assert.deepStrictEqual(await checkNameAndSalt({ name, salt: a.salt, commitment: a.commitment }), no, JSON.stringify(name));
  }
  const otherSalt = a.salt.slice(0, 31) + (a.salt[31] === "0" ? "1" : "0");
  assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Matched Person", salt: otherSalt, commitment: a.commitment }), no, "a different salt");
  assert.notStrictEqual(a.reference, b.reference);
  assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Matched Person", salt: a.salt, commitment: b.commitment }), no,
    "the same name and salt against a different reference's commitment");
});

// ── Normalisation exactly as the adoption ──

test("[NFC and trim] an NFD spelling and surrounding whitespace match the adoption", async () => {
  const a = await adopt("Zoë Qzp");
  for (const name of ["Zoë Qzp", "  Zoë Qzp  ", "\tZoë Qzp\n", " Zoë Qzp﻿"]) {
    assert.deepStrictEqual(await checkNameAndSalt({ name, salt: a.salt, commitment: a.commitment }), { result: "match" }, JSON.stringify(name));
  }
});

test("[NFC and trim] trimming before or after NFC gives the same string, for every whitespace character next to a combining mark", () => {
  const whitespace = [];
  for (let cp = 0; cp <= 0xffff; cp++) {
    const ch = String.fromCharCode(cp);
    if (ch.trim() === "" && ch !== "") whitespace.push(ch);
  }
  assert.ok(whitespace.length >= 25, `found ${whitespace.length} whitespace characters`);
  const marks = ["́", "̈", "̧", "⃝"];
  for (const ws of whitespace) {
    for (const m of marks) {
      for (const s of [`${ws}a${m}${ws}`, `${ws}${m}a${ws}`, `a${ws}${m}`, `${m}${ws}a`, `${ws} a ${ws}`]) {
        assert.strictEqual(s.trim().normalize("NFC"), s.normalize("NFC").trim(), JSON.stringify(s));
        assert.strictEqual(normaliseAdopterName(s), s.trim().normalize("NFC"));
      }
    }
  }
});

test("[salt input] as shown on the confirmation page: capitals and surrounding whitespace accepted; anything else is bad_salt", async () => {
  const a = await adopt("Qzp Salt Person");
  for (const salt of [a.salt.toUpperCase(), `  ${a.salt}\n`]) {
    assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Salt Person", salt, commitment: a.commitment }), { result: "match" });
  }
  for (const salt of [a.salt.slice(1), a.salt + "0", a.salt.slice(0, 31) + "g", `${a.salt.slice(0, 16)} ${a.salt.slice(16)}`, ""]) {
    assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Salt Person", salt, commitment: a.commitment }), { result: "bad_salt" }, JSON.stringify(salt));
    assert.strictEqual(parseSaltInput(salt), null);
  }
});

test("[output] only one of three answers, and nothing about the record", async () => {
  const a = await adopt("Qzp Output Person");
  for (const args of [
    { name: "Qzp Output Person", salt: a.salt, commitment: a.commitment },
    { name: "x", salt: a.salt, commitment: a.commitment },
    { name: "x", salt: "zz", commitment: a.commitment },
    { name: "x", salt: a.salt, commitment: "not a commitment" },
  ]) {
    const out = await checkNameAndSalt(args);
    assert.deepStrictEqual(Object.keys(out), ["result"]);
    assert.ok(["match", "no_match", "bad_salt"].includes(out.result));
  }
});

// ── Nothing leaves the browser ──

test("[no network] a check makes no request of any kind", async () => {
  const a = await adopt("Qzp Network Person");
  const realFetch = global.fetch;
  const realXhr = global.XMLHttpRequest;
  const realBeacon = global.navigator && global.navigator.sendBeacon;
  const calls = [];
  global.fetch = async (...args) => { calls.push(["fetch", ...args]); throw new Error("no network in a check"); };
  global.XMLHttpRequest = function () { calls.push(["xhr"]); throw new Error("no network in a check"); };
  if (global.navigator) global.navigator.sendBeacon = () => { calls.push(["beacon"]); return false; };
  try {
    assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Network Person", salt: a.salt, commitment: a.commitment }), { result: "match" });
    assert.deepStrictEqual(await checkNameAndSalt({ name: "wrong", salt: a.salt, commitment: a.commitment }), { result: "no_match" });
  } finally {
    global.fetch = realFetch;
    global.XMLHttpRequest = realXhr;
    if (global.navigator && realBeacon) global.navigator.sendBeacon = realBeacon;
  }
  assert.deepStrictEqual(calls, []);
});

test("[component] the form cannot send, store or put the name and salt in the address", () => {
  // Code only: the header comment names what the component never does.
  const src = read("src", "wiki", "NameSaltCheck.jsx").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  assert.match(src, /import \{ checkNameAndSalt \} from "\.\.\/lib\/adopterCommitment\.js";/, "the shared code");
  for (const banned of ["fetch(", "XMLHttpRequest", "sendBeacon", "localStorage", "sessionStorage", "document.cookie", "history.", "location.search", "location.assign", "location.replace", " action=", " method="]) {
    assert.ok(!src.includes(banned), `NameSaltCheck.jsx must not contain ${banned}`);
  }
  assert.ok(!/location(\.\w+)?\s*=(?!=)/.test(src), "the address is never written (reading location.hash is allowed)");
  assert.ok(!/<input[^>]*\sname=/.test(src), "inputs carry no name attribute");
  assert.match(src, /e\.preventDefault\(\)/, "submit never reaches the browser's default");
  assert.equal((src.match(/autoComplete="off"/g) || []).length, 2);
  assert.equal((src.match(/spellCheck=\{false\}/g) || []).length, 2);
});

// ── One recipe ──

test("[one implementation] the adoption and the check share adopterCommitment.js, which has no node: import", () => {
  const lib = read("src", "lib", "adopterCommitment.js");
  assert.ok(!/from "node:/.test(lib), "browser-safe: no node: import");
  assert.match(read("api", "_lib", "adoptionCore.js"), /import \{ newSalt, commitAdopterName, bytesToHex \} from "\.\.\/\.\.\/src\/lib\/adopterCommitment\.js";/);
  // No second builder of the UPD-ADOPTER-v1 bytes anywhere: no other file
  // defines the domain as a constant or feeds it to a hash or an encoder. (Files
  // may NAME the recipe — the issue body's "Commitment recipe:" line does.)
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|jsx|mjs)$/.test(e.name)) files.push(rel);
    }
  };
  for (const d of ["api", "src", "scripts"]) walk(d);
  for (const f of files) {
    if (f === path.join("src", "lib", "adopterCommitment.js")) continue;
    const src = read(f);
    assert.ok(!/(?:const|let|var)\s+\w+\s*=\s*["'`]UPD-ADOPTER-v1["'`]/.test(src), `${f} defines the UPD-ADOPTER-v1 domain — a second copy of the recipe`);
    assert.ok(!/(update|encode|from)\(\s*["'`]UPD-ADOPTER-v1/.test(src), `${f} hashes the UPD-ADOPTER-v1 domain — a second copy of the recipe`);
  }
});

test("[async] every call to commitAdopterName or verifyAdopterCommitment is awaited, and no salt is hex-encoded with .toString(\"hex\")", () => {
  const files = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(REPO, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name);
      if (e.isDirectory()) walk(rel);
      else if (/\.(js|jsx|mjs)$/.test(e.name)) files.push(rel);
    }
  };
  for (const d of ["api", "src", "scripts"]) walk(d);
  let calls = 0;
  for (const f of files) {
    const code = read(f).split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
    for (const m of code.matchAll(/(\w+\s+)?\b(commitAdopterName|verifyAdopterCommitment)\s*\(/g)) {
      const before = code.slice(Math.max(0, m.index - 40), m.index + (m[1] ? m[1].length : 0));
      if (/\b(async\s+)?function\s*$|function\s+$/.test(before) || /\bfunction\s+$/.test(m[1] || "")) continue; // the definition
      if (/import\s*\{[^}]*$/.test(code.slice(Math.max(0, m.index - 200), m.index))) continue;             // an import list
      calls += 1;
      assert.ok(/\bawait\s+$/.test(before), `${f}: ${m[2]}(…) is not awaited`);
    }
    assert.ok(!/salt\w*\s*\.toString\(\s*["']hex["']\s*\)/i.test(code), `${f}: a salt is hex-encoded with .toString("hex") — use bytesToHex`);
  }
  assert.ok(calls >= 2, `found ${calls} calls`);
});

// ── Finding the record by its commitment ──
//
// public/api/adoptions.json has no commitment row yet (its curated rows are all
// legacy name rows), so the row is made the way a real one will be: a real
// adoption's issue body, curated by the curator's own parseIssue + orderedRow.

test("[lookup] a curator-made row is found by its commitment under adopter_commitment; an unknown commitment is not", async () => {
  const created = [];
  const octokit = {
    search: { issuesAndPullRequests: async ({ q }) => q.includes("in:body") ? { data: { total_count: 0, items: [] } } : { data: { total_count: 0 } } },
    issues: { create: async (args) => { created.push(args); return { data: { html_url: "https://example.invalid/i/1", number: 1 } }; } },
  };
  // Seeded as the real counter will be at launch (the highest real serial, 7),
  // so the new row cannot collide with a real one.
  const references = fakeReferences();
  references.counters.set(2026, 7);
  const a = await createAdoptionIssue(octokit, { path: "person", data: { fullName: "Qzp Ledger Person", email: "p@example.org" }, adoptionDate: "2026-11-28" },
    { saltStore: { put: async () => ({ ok: true, status: 201 }) }, references });
  assert.strictEqual(a.reference, "UPD-2026-0008");
  const parsed = parseIssue({ number: 1, title: created[0].title, body: created[0].body });
  assert.ok(parsed, "the curator accepts the adoption's own issue");
  const row = orderedRow({ ...parsed, status: "confirmed" });
  assert.strictEqual(row.adopter_commitment, a.adopterCommitment, "the field the curator publishes");
  assert.strictEqual(row.name, undefined, "a commitment row carries no name");

  const realRows = JSON.parse(read("public", "api", "adoptions.json")).adoptions;
  const ledger = [...realRows, row];
  assert.strictEqual(findByCommitment(ledger, a.adopterCommitment), row, "found by its commitment");
  assert.strictEqual(findByReference(ledger, a.reference), row, "and by its reference");
  assert.strictEqual(findByCommitment(ledger, "sha256-salted:" + "0".repeat(64)), null, "an unknown commitment is not found");
  // The record found is the one the check runs against, end to end.
  assert.deepStrictEqual(await checkNameAndSalt({ name: "Qzp Ledger Person", salt: a.saltHex, commitment: findByCommitment(ledger, a.adopterCommitment).adopter_commitment }), { result: "match" });
});

test("[lookup] the real ledger file: no name row is ever matched by a commitment, and any commitment row is found by its own value", () => {
  const rows = JSON.parse(read("public", "api", "adoptions.json")).adoptions;
  assert.ok(rows.length >= 1);
  for (const r of rows) {
    if (typeof r.adopter_commitment === "string") {
      assert.strictEqual(findByCommitment(rows, r.adopter_commitment.toLowerCase()), r, r.reference);
    } else {
      assert.ok(!("adopter_commitment" in r), `${r.reference}: a name row has no commitment field`);
    }
  }
  assert.strictEqual(findByCommitment(rows, "sha256-salted:" + "f".repeat(64)), null);
  assert.ok(read("src", "wiki", "ConsciencePortal.jsx").includes('import { findByReference, findByCommitment } from "../lib/ledgerLookup.js";'), "the verify page uses these lookups");
});

// ── Finding it ──

test("[links] from the ledger and from the salt panel, carrying the public reference only", () => {
  assert.strictEqual(CHECK_ANCHOR, "check");
  assert.strictEqual(nameSaltCheckUrl("UPD-2026-0001"), "https://conscience.wiki/verify/UPD-2026-0001#check");
  assert.strictEqual(nameSaltCheckUrl("UPD-2026-10000"), "https://conscience.wiki/verify/UPD-2026-10000#check");
  const ledger = read("src", "wiki", "WikiLedger.jsx");
  assert.ok(ledger.includes('href={`/verify/${encodeURIComponent(record.reference)}${navSuffix()}#${CHECK_ANCHOR}`}>{CHECK_TEXT.ledgerLink}</a>'));
  const confirm = read("src", "AdoptConfirm.jsx");
  assert.ok(confirm.includes("<a href={nameSaltCheckUrl(reference)}"), "the salt panel links to the check");
  assert.ok(confirm.includes("reference={reference}"), "the panel is given the reference");
  const portal = read("src", "wiki", "ConsciencePortal.jsx");
  assert.ok(portal.includes('{d.kind === "commitment" && (\n            <NameSaltCheck key={record.reference} commitment={d.commitment} />'),
    "mounted under a commitment record, reset when the record changes");
  assert.match(portal, /if \(COMMITMENT_PATTERN\.test\(value\.toLowerCase\(\)\)\) return \{ kind: "commitment"/, "a commitment is accepted as input");
});

// ── The approved wording ──

test("[wording] the verify page, the ledger link and the salt panel link, as approved", () => {
  assert.deepStrictEqual({ ...CHECK_TEXT }, {
    heading: "Check a name and salt",
    intro: "If you hold the name and salt behind this commitment, you can check them here. The check runs in your browser: the name and salt are not sent anywhere, stored, or added to the page address.",
    nameLabel: "Name, exactly as given at adoption",
    saltLabel: "Salt",
    button: "Check",
    matchLead: "Matches.",
    match: "This name and salt produce the commitment on this record.",
    noMatchLead: "Does not match.",
    noMatch: "This name and salt do not produce the commitment on this record.",
    badSalt: "That is not a salt as shown on the confirmation page: 32 characters, using 0–9 and a–f.",
    howLabel: "How it is computed:",
    how: "The SHA-256 of UPD-ADOPTER-v1, a zero byte, the name (spaces removed from both ends, then Unicode NFC), a zero byte, and the salt decoded from hex, written as sha256-salted: followed by lowercase hex. Capital letters in the name matter.",
    ledgerLink: "Check a name and salt →",
  });
  assert.strictEqual(SALT_PANEL.checkLink, "Check your name and salt →");
});

test("[the three promises] each committed sentence still stands, and now has the check behind it", () => {
  for (const nameDisplayed of [true, false]) {
    assert.ok(saltPanelParagraph({ nameDisplayed }).includes("With it you can prove this record is yours (recipe UPD-ADOPTER-v1)"));
  }
  assert.ok(SECOND_OPENING_TEXT.includes("If you kept it, it still proves this record is yours"));
  assert.ok(confirmationEmailHtml({ confirmUrl: "https://x.example/c" }).includes("The salt is shown once, so keep a copy. It lets you prove the record is yours."));
  assert.ok(!read("src", "lib", "confirmPage.js").includes("shipping before the merge"), "the salt panel no longer waits on this check");
  assert.ok(!/record is yours" \(the public name-and-salt check on the verify page\)\./.test(read("api", "_lib", "email.js")), "the email no longer waits on it either");
});
