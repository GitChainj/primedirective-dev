// The Conscience Mark's label: ONE shared function (src/lib/markLabel.js)
// decides ADOPTER vs OPERATOR, used by the ledger curator (which publishes it as
// the row's unhashed mark_label) and by /adopt/confirm; /verify reads the
// published value. OPERATOR only for an organisation that is org-verified AND
// has declared the Platform Rule, and is not revoked or withdrawn. Existing
// records — none of which recorded a declaration — stay ADOPTER. Adoption
// hashes are unchanged.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { markLabelFor, markLabelFromRow, MARK_LABELS } from "../src/lib/markLabel.js";
import { MARK_LABELS as INJECTOR_LABELS } from "../src/lib/conscienceMark.js";
import { deriveMarkLabel, markLabelForSeed, orderedRow, verifySeededRow } from "../scripts/curate-ledger.mjs";
import { recomputeRowHash } from "../src/lib/adoptionHash.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");

test("markLabelFor: OPERATOR only for org + verified + declared, and not ended", () => {
  assert.deepStrictEqual(MARK_LABELS, ["ADOPTER", "OPERATOR"]);
  assert.strictEqual(INJECTOR_LABELS, MARK_LABELS, "the injector uses the same list");
  for (const path of ["organisation", "person", "ai-system", undefined]) {
    for (const orgVerified of [true, false, undefined]) {
      for (const platformRuleDeclared of [true, false, undefined, "true", 1]) {
        for (const status of ["confirmed", "provisional", "revoked", "withdrawn", undefined]) {
          const want = path === "organisation" && orgVerified === true && platformRuleDeclared === true
            && status !== "revoked" && status !== "withdrawn" ? "OPERATOR" : "ADOPTER";
          assert.strictEqual(markLabelFor({ path, orgVerified, platformRuleDeclared, status }), want,
            JSON.stringify({ path, orgVerified, platformRuleDeclared, status }));
        }
      }
    }
  }
  assert.strictEqual(markLabelFor(), "ADOPTER");
});

test("markLabelFromRow: only an exact OPERATOR on a live row; anything else reads ADOPTER", () => {
  assert.strictEqual(markLabelFromRow({ mark_label: "OPERATOR", status: "confirmed" }), "OPERATOR");
  for (const row of [null, {}, { mark_label: "ADOPTER" }, { mark_label: "operator" }, { mark_label: "OPERATOR ", status: "confirmed" },
    { mark_label: "OPERATOR", status: "revoked" }, { mark_label: "OPERATOR", status: "withdrawn" }]) {
    assert.strictEqual(markLabelFromRow(row), "ADOPTER", JSON.stringify(row));
  }
});

const ORG = { path: "organisation", reference: "UPD-2026-0101" };
const issue = (...labels) => ({ labels: labels.map((name) => ({ name })) });

test("the curator: an org-verified organisation stays ADOPTER without a recorded declaration (every existing record)", () => {
  assert.strictEqual(deriveMarkLabel(issue("adoption-organisation", "org-verified"), ORG, "confirmed"), "ADOPTER");
  assert.strictEqual(deriveMarkLabel(issue("adoption-organisation"), { ...ORG, platform_rule_declared: true }, "provisional"), "ADOPTER",
    "declared but not yet verified");
  assert.strictEqual(deriveMarkLabel(issue("adoption-organisation", "org-verified"), { ...ORG, platform_rule_declared: true }, "confirmed"), "OPERATOR");
  assert.strictEqual(deriveMarkLabel(issue("org-verified"), { ...ORG, platform_rule_declared: true }, "revoked"), "ADOPTER", "ended");
  assert.strictEqual(deriveMarkLabel(issue("org-verified"), { path: "person", platform_rule_declared: true }, "confirmed"), "ADOPTER");
});

test("the curator: a seeded row keeps OPERATOR only if live; a row without a label gets ADOPTER", () => {
  assert.strictEqual(markLabelForSeed({ status: "confirmed" }), "ADOPTER");
  assert.strictEqual(markLabelForSeed({ status: "confirmed", mark_label: "OPERATOR" }), "OPERATOR");
  assert.strictEqual(markLabelForSeed({ status: "revoked", mark_label: "OPERATOR" }), "ADOPTER");
  assert.strictEqual(markLabelForSeed({ status: "confirmed", mark_label: "SOMETHING" }), "ADOPTER");
});

test("mark_label is published after status, unhashed: every live ledger row's hash is unchanged by it", async () => {
  const rows = JSON.parse(read("public", "api", "adoptions.json")).adoptions;
  assert.ok(rows.length > 0);
  for (const r of rows) {
    const labelled = orderedRow({ ...r, mark_label: markLabelForSeed(r) });
    assert.deepStrictEqual(Object.keys(labelled).slice(-2), ["status", "mark_label"], r.reference);
    assert.strictEqual(labelled.mark_label, "ADOPTER", `${r.reference}: existing records stay ADOPTER`);
    assert.strictEqual(await recomputeRowHash(labelled), await recomputeRowHash(r), `${r.reference}: hash unchanged`);
    assert.ok((await verifySeededRow(labelled)).ok, `${r.reference}: still verifies`);
  }
  // A row without the field round-trips without it (orderedRow omits absent fields).
  assert.ok(!("mark_label" in orderedRow({ reference: "UPD-2026-0001", status: "confirmed" })));
});

test("one function decides: the curator and /adopt/confirm call markLabelFor; /verify reads the published label", () => {
  assert.match(read("scripts", "curate-ledger.mjs"), /import \{ markLabelFor, markLabelFromRow \} from "\.\.\/src\/lib\/markLabel\.js";/);
  const confirm = read("src", "AdoptConfirm.jsx");
  assert.match(confirm, /import \{ markLabelFor \} from "\.\/lib\/markLabel\.js";/);
  assert.match(confirm, /label=\{markLabel\}/);
  assert.match(confirm, /label: markLabel, name: markName/, "the email's Mark agrees with the page's");
  assert.match(read("src", "wiki", "ConsciencePortal.jsx"), /label=\{markLabelFromRow\(record\)\}/);
  // Nowhere else picks OPERATOR in code: the token "OPERATOR" as a string value
  // appears only in the shared function and the /organizations example.
  const allowed = new Set(["src/lib/markLabel.js", "src/Organizations.jsx"]);
  const walk = (dir) => fs.readdirSync(path.join(REPO, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : /\.(m?js|jsx)$/.test(e.name) ? [path.join(dir, e.name)] : []);
  for (const f of [...walk("src"), ...walk("api"), ...walk("scripts")]) {
    if (allowed.has(f)) continue;
    assert.ok(!/["'`]OPERATOR["'`]/.test(read(f)), `${f} decides no label of its own`);
  }
});
