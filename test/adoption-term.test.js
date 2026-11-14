// The 12-month term is derived in ONE place (src/lib/adoptionTerm.js) and used
// by both the salt record (api/_lib/adoptionCore.js) and, independently, by the
// ledger curator. These tests pin the shared helper's shape AND that it can
// never drift from the curator's expiresFor — if someone edits one, this fails.

import test from "node:test";
import assert from "node:assert";
import { expiresFromDate } from "../src/lib/adoptionTerm.js";
import { expiresFor } from "../scripts/curate-ledger.mjs";

test("expiresFromDate adds 12 months and formats YYYY-MM-DD", () => {
  assert.strictEqual(expiresFromDate("2026-10-27"), "2027-10-27");
  assert.strictEqual(expiresFromDate("2026-02-29"), "2027-03-01"); // 2026 is not a leap year; rolls over
  assert.strictEqual(expiresFromDate("not-a-date"), null);
  assert.match(expiresFromDate("2026-01-01"), /^\d{4}-\d{2}-\d{2}$/);
});

test("expiresFromDate and the curator's expiresFor can never drift", () => {
  for (const d of ["2026-01-01", "2026-02-29", "2026-10-27", "2027-12-31", "2028-02-29", "2028-06-15"]) {
    assert.strictEqual(expiresFromDate(d), expiresFor(d), `same term for ${d}`);
  }
});
