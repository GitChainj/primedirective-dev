#!/usr/bin/env node
// scripts/curate-ledger.mjs
//
// Steward-run tooling (NOT CI) to curate public/api/adoptions.json from the
// public GitHub adoption issues.
//
// ── What is verified, and what happens on failure ──
// EVERY row is independently re-hashed with the project's canonical algorithm,
// against THAT ROW'S OWN recorded conscience_version — never against the current
// CONSCIENCE_SHA256, so an adoption made under an earlier covenant text keeps
// verifying after the text is revised.
//
// The two cases differ in consequence, deliberately:
//
//   INBOUND ISSUE  — parsed from the issue's Verification block. A hash mismatch
//                    is REFUSED: the row is not added. Nothing is lost by
//                    declining to admit an unverifiable record.
//
//   EXISTING ROW   — already in the ledger. A hash mismatch is WARNED and the
//                    row is KEPT. The founding records (UPD-2026-0001 / 0006 /
//                    0007) have no adoption issue to re-derive them from, so
//                    dropping one would silently delete a founding record —
//                    worse than surfacing it loudly for the Steward.
//
// So: no row enters the ledger unverified, and no row leaves it unannounced.
// Every run prints "Ledger rows re-verified: n/m". Before 2026-10-15 existing
// rows were seeded without being re-checked while this header claimed otherwise;
// that gap is what the re-verification above closes.
//
// The ledger schema is six HASHED fields — reference, name, path, date, hash,
// conscience_version — plus two NON-HASHED fields: status, and adopter_did (the
// adopting AI's did:key, recorded so a verifier can challenge it to sign a
// nonce). Brief statements and narrative stay in the issues. Only the six hashed
// fields enter the adoption hash; the hash-refusal below is keyed on them alone.
//
// Two further NON-HASHED fields accompany an AI record: key_custody (who holds
// the key) and comprehension (whether understanding has been demonstrated).
// Like adopter_did they are optional, excluded from the completeness check, and
// excluded from the hash — they disclose facts about an adopter, they do not
// define the record.
//
// Idempotent: re-running with no new verifiable adoptions changes nothing (the
// file, including lastUpdated, is left byte-identical). lastUpdated is bumped to
// today's UTC date only when the adoptions array actually changes.
//
// Usage:
//   node scripts/curate-ledger.mjs            # curate and write
//   node scripts/curate-ledger.mjs --dry-run  # print would-be file, write nothing
//
// Requires the `gh` CLI, authenticated, with read access to the repo.

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, appendFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

// Canonical algorithm — reuse the exact string-builder and Conscience anchor the
// browser verifier uses, so a hash curated here is the hash verify recomputes.
// The anchor constant is deliberately NOT imported here: this script only ever
// verifies existing records, and every one of them carries its own recorded
// conscience_version. A curator that reached for the current constant would be
// the version-drift bug all over again. For what the various 64-hex values in
// this project are, see the "FOUR HASHES, TWO KINDS" note in
// src/lib/conscienceVersion.js.
import { COMMITMENT_RECIPE, recomputeRowHash } from "../src/lib/adoptionHash.js";
import { REFERENCE_PATTERN, compareReferences } from "../src/lib/referenceOrder.js";
import { markLabelFor, markLabelFromRow } from "../src/lib/markLabel.js";
import { parsePlatformRuleDeclaration } from "../src/lib/platformRule.js";

const REPO = "GitChainj/primedirective-dev";
const ADOPTION_LABELS = new Set(["adoption-person", "adoption-organisation", "adoption-ai-system"]);
const ORG_PENDING_LABEL = "org-pending-verification";
const ORG_VERIFIED_LABEL = "org-verified";
// R6b: the two TERMINAL lifecycle labels. A steward applies `revoked` for a
// Foundation revocation (for-cause) and `withdrawn` for an adopter-ended
// adoption. They are DISTINCT public facts and both are terminal.
const REVOKED_LABEL = "revoked";
const WITHDRAWN_LABEL = "withdrawn";
const TERMINAL_STATUSES = new Set(["revoked", "withdrawn"]);
const REFERENCE_RE = REFERENCE_PATTERN;

// Sort rows by reference for a stable, readable ledger: year, then serial as a
// number (so UPD-2026-10000 follows UPD-2026-9999), legacy T form last.
export function sortByReference(rows) {
  return [...rows].sort((a, b) => compareReferences(a.reference, b.reference));
}

// Ledger status (NOT hashed). Terminal lifecycle wins first: `revoked` (Foundation
// ended it) and `withdrawn` (adopter ended it) are distinct and read from labels,
// the same way org-verified is. Otherwise an adoption is "provisional" only while
// a registered organisation still awaits the Steward's org-verified label —
// derivable from labels ALONE, never from path. Everything else — person,
// ai-system, unregistered organisation, verified organisation — is "confirmed".
// Human issues exist only after email confirmation, and ai-system issues are
// created confirmed, so issue existence already implies confirmation.
//
// NOTE: "lapsed" is NOT a status — it is derived live from `expires` (now >
// expires) by the reader (verify-challenge, the UI), never stored here, because a
// cron curator could never keep a date-derived status fresh between runs.
export function deriveStatus(issue) {
  const labels = (issue.labels || []).map((l) => (typeof l === "string" ? l : l && l.name));
  if (labels.includes(REVOKED_LABEL)) return "revoked";
  if (labels.includes(WITHDRAWN_LABEL)) return "withdrawn";
  const provisional = labels.includes(ORG_PENDING_LABEL) && !labels.includes(ORG_VERIFIED_LABEL);
  return provisional ? "provisional" : "confirmed";
}

// Status for a ledger row that has no matching issue this run (e.g. the founding
// UPD-2026-0001). Keep any status already recorded — which PRESERVES a terminal
// status (revoked/withdrawn), so a record ended once stays ended even if its issue
// or labels later change; otherwise default to "confirmed". Provisional is never
// inferred from path — only from labels, which require a live issue to read.
export function statusForSeed(r) {
  return r.status || "confirmed";
}

// The Mark's label for a row (NOT hashed): decided by the one shared function,
// from the issue's labels (org-verified) and the Platform Rule declaration the
// adoption recorded. A row with no declaration — every record before the
// organisation path recorded one — stays ADOPTER.
export function deriveMarkLabel(issue, parsed, status) {
  const labels = (issue.labels || []).map((l) => (typeof l === "string" ? l : l && l.name));
  return markLabelFor({
    path: parsed.path,
    orgVerified: labels.includes(ORG_VERIFIED_LABEL),
    platformRuleDeclared: parsed.platform_rule_declared === true,
    status,
  });
}

// A seeded row with no matching issue this run keeps the label it has, but an
// ended record or an unknown value reads as ADOPTER; a row without one gets
// ADOPTER — the shared reader's rule, not a second copy of it.
export function markLabelForSeed(r) {
  return markLabelFromRow(r);
}

// R6b: the adoption lifetime. A record is live for 12 months from its adopted
// date; past that it is "lapsed" (recoverable, seniority intact), which the reader
// derives from this date. Stored NON-HASHED, so it can move on renewal without
// touching the hash.
//
// LOCKED renewal rules (the recommitment flow is a later fast-follow — NOT
// enforced here; Commit 1 only stores `expires` and refuses anything past it):
//   * ANCHOR: the next deadline anchors to the ORIGINAL adoption anniversary —
//     a late recommitment within grace does not push the anniversary forward.
//   * GRACE: 28 days (4 weeks) after expiry. Recommit within it and the unbroken
//     chain + seniority (the immutable adopted_date) survive; past it the chain
//     breaks and recommitment is a fresh adoption.
// Returns the anniversary string, or null on an unparseable date (one bad row
// must not abort the whole curation run).
function plusTwelveMonths(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!m) return null;
  const [, y, mo, d] = m.map(Number);
  const dt = new Date(Date.UTC(y, (mo - 1) + 12, d));
  return Number.isNaN(dt.getTime()) ? null : dt.toISOString().slice(0, 10);
}
// expires = adopted_date + 12 months, but PRESERVE a larger existing value so a
// future renewal that bumped it is not clobbered on re-curation. YYYY-MM-DD string
// comparison is chronological. Returns null on an unparseable date — the caller
// then leaves `expires` unset and warns, rather than crashing the run.
export function expiresFor(date, existing) {
  const base = plusTwelveMonths(date);
  if (!base) return null;
  return existing && String(existing) > base ? String(existing) : base;
}

// Re-verify a row that is already in the ledger, against ITS OWN recorded
// conscience_version.
//
// WARN, never refuse. An inbound issue that fails is refused because nothing is
// lost by declining to add it. A row already in the ledger is different: the
// three founding records (UPD-2026-0001 / 0006 / 0007) have no corresponding
// adoption issue to re-derive them from, so dropping one on a hash mismatch
// would silently delete a founding record — a far worse outcome than printing a
// loud warning and leaving it in place for the Steward to investigate.
//
// Returns { ok, detail } — ok:false never means "discard", only "say so".
export async function verifySeededRow(r) {
  if (!r || typeof r.hash !== "string") {
    return { ok: false, detail: "row has no hash field" };
  }
  let recomputed;
  try {
    recomputed = await recomputeRowHash(r);
  } catch (err) {
    // Thrown when conscience_version is absent or malformed: such a row cannot
    // be verified at all, which is itself worth surfacing.
    return { ok: false, detail: `cannot verify (${err && err.message})` };
  }
  if (recomputed !== String(r.hash).toLowerCase()) {
    return {
      ok: false,
      detail: `hash mismatch (ledger ${String(r.hash).slice(0, 12)}… vs recomputed ${recomputed.slice(0, 12)}…)`,
    };
  }
  return { ok: true };
}

// Write a result line for a GitHub Actions runner, if one is present.
// changedRefs is an array of { reference, status }.
function emitActionOutputs(changed, changedRefs) {
  const outPath = process.env.GITHUB_OUTPUT;
  if (!outPath) return;
  const message = changed && changedRefs.length === 1
    ? `Ledger: promote ${changedRefs[0].reference} (${changedRefs[0].status})`
    : "Ledger: regenerate";
  appendFileSync(outPath, `changed=${changed ? "true" : "false"}\nmessage=${message}\n`);
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const LEDGER_PATH = join(__dirname, "..", "public", "api", "adoptions.json");

const DRY_RUN = process.argv.includes("--dry-run");

// Pull the display name from the issue title: "Adoption (<path>): <name>".
function nameFromTitle(title) {
  const m = /^Adoption \([a-z-]+\):\s*(.+)$/.exec(String(title || "").trim());
  return m ? m[1].trim() : null;
}

function field(body, re) {
  const m = re.exec(body);
  return m ? m[1].trim() : null;
}

// Parse an issue into a candidate ledger row, or null if it has no complete
// Verification block. Returns { reference, name, path, date, hash, conscience_version }.
export function parseIssue(issue) {
  const body = String(issue.body || "");
  const reference = field(body, /\*\*Reference:\*\*\s*([^\s]+)/);
  const path = field(body, /\*\*Path:\*\*\s*([a-z-]+)/);
  const date = field(body, /\*\*Adoption date:\*\*\s*(\d{4}-\d{2}-\d{2})/);
  const conscience_version = field(body, /Conscience version \(SHA-256\):\*\*\s*`?([0-9a-f]{64})`?/);

  // A C8 commitment issue (person / organisation) publishes a salted commitment
  // in place of a name, under a name-free title. It is recognised by the Adopter
  // commitment line. Legacy and ai-system issues keep the name in the title and
  // the "(SHA-256)" hash label, and are parsed exactly as before.
  const isCommitment = /\*\*Adopter commitment:\*\*/.test(body);

  let row;
  if (isCommitment) {
    const fail = (why) => {
      console.warn(`  NOTE     ${reference || `#${issue.number}`}: ${why} — not curated.`);
      return null;
    };
    const adopter_commitment = field(body, /\*\*Adopter commitment:\*\*\s*(sha256-salted:[0-9a-f]{64})/);
    const commitmentRecipe = field(body, /\*\*Commitment recipe:\*\*\s*(\S+)/);
    const hash_recipe = field(body, /\*\*Hash recipe:\*\*\s*(\S+)/);
    const hash = field(body, /\*\*Adoption hash:\*\*\s*([0-9a-f]{64})/);
    // The title carries the reference, not a name — do NOT read a name from it.
    if (!adopter_commitment || !/^sha256-salted:[0-9a-f]{64}$/.test(adopter_commitment)) return fail("adopter_commitment missing or malformed");
    if (commitmentRecipe !== "UPD-ADOPTER-v1") return fail(`commitment recipe ${JSON.stringify(commitmentRecipe)} is not UPD-ADOPTER-v1`);
    if (hash_recipe !== COMMITMENT_RECIPE) return fail(`hash recipe ${JSON.stringify(hash_recipe)} is not ${COMMITMENT_RECIPE}`);
    if (!hash) return fail("adoption hash missing or malformed");
    row = {
      reference,
      name: null,
      adopter_commitment,
      path,
      date,
      hash,
      hash_recipe,
      conscience_version,
      // NON-HASHED and optional. A person / organisation commitment issue carries
      // no DID, so these stay null for it (field() returns null when absent). An
      // ai-system that serves a single individual (R6a) takes the commitment route
      // too, but KEEPS its identity key — so parse the same identity lines here as
      // in the legacy branch, or the erased AI would silently lose its did:key on
      // curation and become unchallengeable.
      adopter_did: field(body, /\*\*Adopter DID:\*\*\s*(did:key:z[1-9A-HJ-NP-Za-km-z]+)/),
      key_custody: field(body, /\*\*Key custody:\*\*\s*(operator_held|self_generated|enclave_attested)/),
      comprehension: field(body, /\*\*Comprehension:\*\*\s*(asserted|demonstrated)/),
    };
  } else {
    row = {
      reference,
      name: nameFromTitle(issue.title),
      path,
      date,
      hash: field(body, /Adoption hash \(SHA-256\):\*\*\s*`?([0-9a-f]{64})`?/),
      conscience_version,
      // NON-HASHED and optional: present for AI adoptions from identity v1 on.
      // Deliberately absent from the completeness check below, so a human or
      // organisation record — which has no DID — still curates.
      adopter_did: field(body, /\*\*Adopter DID:\*\*\s*(did:key:z[1-9A-HJ-NP-Za-km-z]+)/),
      key_custody: field(body, /\*\*Key custody:\*\*\s*(operator_held|self_generated|enclave_attested)/),
      comprehension: field(body, /\*\*Comprehension:\*\*\s*(asserted|demonstrated)/),
    };
  }

  // Completeness: both shapes need reference / path / date / hash /
  // conscience_version; a legacy row additionally needs a name, a commitment row
  // the commitment and its hash_recipe (validated above).
  if (!row.reference || !row.path || !row.date || !row.hash || !row.conscience_version) return null;
  if (isCommitment ? (!row.adopter_commitment || !row.hash_recipe) : !row.name) return null;
  if (!REFERENCE_RE.test(row.reference)) return null;
  // An organisation's Platform Rule declaration (Governing Regulations §5.3):
  // read for the Mark's label, not published as a field of its own. An issue
  // without the line (every organisation adopted before it was recorded) reads
  // as not declared.
  if (row.path === "organisation") {
    const pr = parsePlatformRuleDeclaration(body);
    row.platform_rule_declared = pr.declared;
    row.platform_rule_revision = pr.revision;
  }
  return row;
}

// Order keys to match the ledger's existing schema exactly. A null or undefined
// field is omitted, so a legacy row stays name-only and a commitment row stays
// commitment-only — neither carries the other's empty columns. adopter_commitment
// and hash_recipe sit where the name used to be in the published order.
export function orderedRow(r) {
  const out = {};
  const put = (k, v) => { if (v != null) out[k] = v; };
  put("reference", r.reference);
  put("name", r.name);
  put("adopter_commitment", r.adopter_commitment);
  put("path", r.path);
  put("date", r.date);
  put("hash", r.hash);
  put("hash_recipe", r.hash_recipe);
  put("conscience_version", r.conscience_version);
  put("adopter_did", r.adopter_did);
  put("key_custody", r.key_custody);
  put("comprehension", r.comprehension);
  // Lifecycle fields (NON-HASHED, updated over time, deliberately NOT in the
  // drift set): expires moves on renewal, status moves on label changes.
  put("expires", r.expires);
  out.status = r.status;
  // The Mark's label (NON-HASHED; markLabelFor): ADOPTER or OPERATOR, moving
  // like status as the Steward's labels change.
  put("mark_label", r.mark_label);
  return out;
}

function fetchAdoptionIssues() {
  // Authenticate gh from GITHUB_TOKEN (CI) if the CLI has no auth of its own;
  // locally, gh's existing login is used unchanged.
  const out = execFileSync(
    "gh",
    ["issue", "list", "--repo", REPO, "--state", "all",
     "--json", "number,title,body,labels", "--limit", "500"],
    {
      encoding: "utf8",
      env: { ...process.env, GH_TOKEN: process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "" },
    }
  );
  const issues = JSON.parse(out);
  return issues.filter((i) => (i.labels || []).some((l) => ADOPTION_LABELS.has(l.name)));
}

async function main() {
  const existing = JSON.parse(readFileSync(LEDGER_PATH, "utf8"));
  const existingRows = Array.isArray(existing.adoptions) ? existing.adoptions : [];

  // Seed the merge map with the rows already in the ledger (preserves any row
  // that has no corresponding issue, e.g. the founding UPD-2026-0001). Rows
  // without a status yet are defaulted (confirmed); a matching issue may update
  // the status below (never the hashed fields).
  //
  // Every seeded row is RE-VERIFIED here against its own recorded
  // conscience_version. Until 2026-10-15 seeded rows were trusted verbatim while
  // this file's header claimed every curated row hash-verifies — true of inbound
  // issues, not of rows already present. A mismatch warns and the row stays.
  const byRef = new Map();
  let seedOk = 0;
  const seedWarnings = [];
  for (const r of existingRows) {
    const seeded = orderedRow(r);
    seeded.status = statusForSeed(r);
    seeded.mark_label = markLabelForSeed({ ...r, status: seeded.status });
    // Stamp the 12-month lifetime, preserving a larger existing value (a renewal).
    // An unparseable date leaves expires unset (reads as live) rather than crashing.
    const seededExpires = expiresFor(r.date, r.expires);
    if (seededExpires) seeded.expires = seededExpires;
    else { delete seeded.expires; console.warn(`  WARN     ${r.reference}: unparseable adopted date; expires not stamped`); }
    const verdict = await verifySeededRow(r);
    if (verdict.ok) {
      seedOk++;
    } else {
      seedWarnings.push(r.reference);
      console.warn(`  WARNING  ${r.reference}: ${verdict.detail} — row KEPT, not dropped. Investigate before trusting it.`);
    }
    byRef.set(r.reference, seeded);
  }
  console.error(`Ledger rows re-verified: ${seedOk}/${existingRows.length} ` +
                `${seedWarnings.length ? `| FAILED: ${seedWarnings.join(", ")}` : "| all pass"}`);

  const issues = fetchAdoptionIssues();
  let verified = 0, refused = 0, skipped = 0;
  const added = [], statusChanged = [];
  const issueRefsSeen = new Set();

  for (const issue of issues) {
    const parsed = parseIssue(issue);
    if (!parsed) { skipped++; continue; } // no complete Verification block (legacy/test issues)

    const recomputed = await recomputeRowHash(parsed);
    if (recomputed !== parsed.hash) {
      refused++;
      console.warn(`  REFUSED  #${issue.number} ${parsed.reference}: hash mismatch ` +
                   `(issue ${parsed.hash.slice(0, 12)}… vs recomputed ${recomputed.slice(0, 12)}…)`);
      continue;
    }

    // Refuse a second issue claiming a reference already provided by another
    // issue this run — two distinct issues must never collide on one reference.
    if (issueRefsSeen.has(parsed.reference)) {
      refused++;
      console.warn(`  REFUSED  #${issue.number} ${parsed.reference}: duplicate reference (already provided by another issue this run).`);
      continue;
    }
    issueRefsSeen.add(parsed.reference);
    verified++;

    // A pre-v1 AI adoption has no DID. That is history, not a defect: the record
    // is complete and hash-verifying, so it curates normally and is only noted.
    if (parsed.path === "ai-system" && !parsed.adopter_did) {
      console.warn(`  NOTE     ${parsed.reference}: adopted before AI identity v1 (no DID recorded).`);
    }

    const status = deriveStatus(issue);

    if (byRef.has(parsed.reference)) {
      // Row already present (seeded from the ledger). Keep the hashed six fields;
      // warn on drift. Status is NOT hashed and MAY change over time (e.g. an
      // organisation gaining org-verified) — so update it. This is the upgrade
      // path, not a gate.
      const cur = byRef.get(parsed.reference);
      const driftBaseKeys = ["reference", "name", "path", "date", "hash", "conscience_version"];
      // driftBaseKeys is the BASE drift-watch set — the fields a later issue must
      // not silently rewrite on an already-curated row. It is NOT "the fields the
      // hash commits to": the recipe selector governs that per row (a legacy row's
      // hash commits to name; a commitment row's to adopter_commitment).
      // adopter_commitment is a commitment row's hashed identity field (its
      // analogue of name); hash_recipe records which recipe produced the hash.
      // Both are immutable once curated, so they join the set. adopter_did is not
      // hashed but is likewise immutable once curated — a key rotation changes the
      // operational key under a DID, never the DID itself — so it joins too.
      const stableKeys = [...driftBaseKeys, "adopter_commitment", "hash_recipe", "adopter_did", "key_custody", "comprehension"];
      // Absent is absent: a row with no DID and an issue with no DID are not in
      // drift, even though one is undefined and the other null.
      const same = (a, b) => (a == null || a === "") ? (b == null || b === "") : a === b;
      const drift = stableKeys.filter((k) => !same(cur[k], parsed[k]));
      if (drift.length) console.warn(`  NOTE     ${parsed.reference} already curated; issue differs in ${drift.join(", ")} (keeping existing).`);
      // A terminal status (revoked/withdrawn) is never downgraded by a later
      // label change — a record ended once stays ended. Otherwise status tracks
      // the issue's labels (e.g. an organisation gaining org-verified).
      if (TERMINAL_STATUSES.has(cur.status)) {
        // keep the terminal status; ignore `status` derived from current labels
      } else if (cur.status !== status) {
        cur.status = status;
        statusChanged.push({ reference: parsed.reference, status });
      }
      // The label follows the (possibly terminal) status and the current labels.
      cur.mark_label = deriveMarkLabel(issue, parsed, cur.status);
    } else {
      const expires = expiresFor(parsed.date);
      if (!expires) console.warn(`  WARN     ${parsed.reference}: unparseable adopted date; expires not stamped`);
      byRef.set(parsed.reference, orderedRow({ ...parsed, status, expires, mark_label: deriveMarkLabel(issue, parsed, status) }));
      added.push({ reference: parsed.reference, status });
    }
  }

  const adoptions = sortByReference([...byRef.values()]);

  // Duplicate adopter names are allowed (e.g. two "LangChain Example Agent"
  // rows) — never refused, only surfaced for the Steward's attention.
  const nameCounts = new Map();
  for (const r of adoptions) nameCounts.set(r.name, (nameCounts.get(r.name) || 0) + 1);
  const dupNames = [...nameCounts.entries()].filter(([, n]) => n > 1).map(([name]) => name);
  if (dupNames.length) console.warn(`  NOTE     duplicate adopter name(s) present (not refused): ${dupNames.join("; ")}`);

  // Idempotency: only change lastUpdated if the rows actually changed.
  const rowsChanged = JSON.stringify(adoptions) !== JSON.stringify(existingRows.map(orderedRow));
  const lastUpdated = rowsChanged ? new Date().toISOString().slice(0, 10) : existing.lastUpdated;

  const next = { adoptions, lastUpdated };
  const nextText = JSON.stringify(next, null, 2) + "\n";

  const fmt = (a) => a.map((c) => `${c.reference} (${c.status})`).join(", ");
  console.error(`\nIssues scanned: ${issues.length} | verified: ${verified} | refused: ${refused} | ` +
                `skipped (no Verification block): ${skipped}`);
  console.error(added.length ? `Added: ${fmt(added)}` : "Added: (none)");
  if (statusChanged.length) console.error(`Status changed: ${fmt(statusChanged)}`);
  console.error(`Ledger rows: ${existingRows.length} → ${adoptions.length}`);

  // Surface a result to a GitHub Actions runner, if present.
  emitActionOutputs(rowsChanged, [...added, ...statusChanged]);

  if (DRY_RUN) {
    console.error("\n--dry-run: would write the following (no file changed):\n");
    process.stdout.write(nextText);
    return;
  }

  if (!rowsChanged) {
    console.error("\nNo changes — ledger already current (idempotent, not rewritten).");
    return;
  }

  writeFileSync(LEDGER_PATH, nextText);
  console.error(`\nWrote ${LEDGER_PATH} (lastUpdated → ${lastUpdated}).`);
}

// Run main() only when this file is the process entry point — not when a test
// (or any other module) imports it for its exports. Compare realpaths, not raw
// strings, so symlinks and relative-vs-absolute argv forms still match. The
// workflow invokes `node scripts/curate-ledger.mjs`, for which this is true.
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  main().catch((err) => { console.error(err); process.exit(1); });
}
