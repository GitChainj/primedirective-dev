// api/_lib/liveness.js — the four-state liveness derivation shared by
// verify-challenge and the preferences read proxy. Source-level pins on the SHAPE
// of the whitelist (they moved here with the function out of verify-challenge).
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";
import { liveness } from "../api/_lib/liveness.js";

const REPO = path.resolve(import.meta.dirname, "..");

test("liveness: the LIVE whitelist is exactly {confirmed, provisional}; the curator's live branch matches it", async () => {
  // Source-level, because the point is the SHAPE of the check: a blacklist would
  // wave through a status nobody thought of, which is the failure mode here.
  const src = fs.readFileSync(path.join(REPO, "api", "_lib", "liveness.js"), "utf8");
  assert.match(src, /const LIVE_STATUSES = new Set\(\["confirmed", "provisional"\]\)/);
  assert.match(src, /LIVE_STATUSES\.has\(/, "the check must consult the whitelist");
  // This pins that the curator's live branch yields precisely the two statuses
  // the whitelist admits, so liveness and the curator cannot drift on what
  // "live" means.
  const curator = fs.readFileSync(path.join(REPO, "scripts", "curate-ledger.mjs"), "utf8");
  assert.match(curator, /provisional \? "provisional" : "confirmed"/);
});

test("one record through all four states: live, lapsed, withdrawn, revoked", () => {
  const row = { reference: "UPD-2026-0099", status: "confirmed", expires: "2027-06-30" };
  const lastMoment = Date.parse("2027-06-30T23:59:59.999Z"); // live through the whole expiry day
  const afterTerm = lastMoment + 1;

  // 1. Live: within its term, to the last millisecond of the expiry day.
  assert.deepStrictEqual(liveness(row, lastMoment), { live: true, reason: null });

  // 2. Lapsed: the same row, one millisecond later.
  const lapsed = liveness(row, afterTerm);
  assert.strictEqual(lapsed.live, false);
  assert.match(lapsed.reason, /has lapsed/);

  // 3. Withdrawn by the adopter, within the term.
  const withdrawn = liveness({ ...row, status: "withdrawn" }, lastMoment);
  assert.strictEqual(withdrawn.live, false);
  assert.match(withdrawn.reason, /withdrawn by the adopter/);

  // 4. Revoked by the Foundation, within the term.
  const revoked = liveness({ ...row, status: "revoked" }, lastMoment);
  assert.strictEqual(revoked.live, false);
  assert.match(revoked.reason, /revoked by the Foundation/);

  // A terminal status still names itself after the term has ended.
  assert.match(liveness({ ...row, status: "withdrawn" }, afterTerm).reason, /withdrawn by the adopter/);
  assert.match(liveness({ ...row, status: "revoked" }, afterTerm).reason, /revoked by the Foundation/);

  // Three distinct refusal reasons (live has none), so a caller always learns which state it is.
  assert.strictEqual(new Set([lapsed.reason, withdrawn.reason, revoked.reason]).size, 3);
});
