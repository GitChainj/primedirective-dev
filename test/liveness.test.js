// api/_lib/liveness.js — the four-state liveness derivation shared by
// verify-challenge and the preferences read proxy. Source-level pins on the SHAPE
// of the whitelist (they moved here with the function out of verify-challenge).
import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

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
