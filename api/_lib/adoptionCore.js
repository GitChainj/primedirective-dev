// api/_lib/adoptionCore.js
//
// Shared adoption logic for the serverless functions. Imported by both
// api/adopt.js (AI self-adoption — direct create) and api/adopt-confirm.js
// (human paths — created after email confirmation). Files under api/_lib are
// NOT treated as routes by Vercel; they are bundled into the functions that
// import them.
//
// This module is NOT self-contained, and deliberately so. It imports the two
// autonomy-gradient axes from ./autonomyGradient.js and the Conscience anchor
// and its validator from ../../src/lib/conscienceVersion.js, rather than
// defining either here — one definition per thing, reachable by one import
// path. Crossing from api/ into src/lib/ is an established pattern in this
// deployment — api/_lib/attestation.js has imported ../../src/lib/didKey.js
// since AI cryptographic identity v1 (6a1398a) — and Vercel bundles the whole
// import graph into the function.
//
// ── Adoption hash ──
// This MIRRORS src/lib/adoptionHash.js exactly and is verified to produce
// identical output (scratch-tested against the Part-1 anchor value for
// {John Strand, person, 2026-05-03} = 1033c76b…462383c3). If the
// canonicalisation here ever changes, it MUST change in src/lib/adoptionHash.js
// too, or public verification will break. Both read the anchor from the shared
// leaf, so they cannot disagree about which Conscience version is current.

import { createHash } from "node:crypto";
// The two autonomy-gradient axes are DEFINED in the leaf module and imported —
// never re-exported — from here: Axis A (key_custody, declared and never
// inferred) and Axis B (comprehension). They live there rather than here so
// attestation.js can use the same definitions without closing an import cycle.
// One definition, one import path: see api/_lib/autonomyGradient.js.
//
// Only what this module actually uses is imported. KEY_CUSTODY_DEFAULT is not
// here because it is used solely inside keyCustodyFrom().
import {
  KEY_CUSTODY_VALUES,
  keyCustodyFrom,
  COMPREHENSION_V1,
} from "./autonomyGradient.js";
// The Conscience anchor and its validator, likewise DEFINED in one leaf and
// imported — never re-exported — so the browser and the functions cannot hold
// two copies of a hash constant that must agree byte-for-byte. Revising the
// covenant text is now one edit, not two kept in step by hand.
import {
  CONSCIENCE_SHA256,
  requireConscienceVersion,
} from "../../src/lib/conscienceVersion.js";
// Salted adopter-name commitment (non-AI paths) and recipe-A hash, from the same
// leaf modules the browser and attestation.js use — not re-mirrored here.
import { newSalt, commitAdopterName, bytesToHex } from "../../src/lib/adopterCommitment.js";
import { isBlockedName } from "../../src/lib/displayNameFilter.js";
import { computeCommitmentHash, COMMITMENT_RECIPE } from "../../src/lib/adoptionHash.js";
import { expiresFromDate } from "../../src/lib/adoptionTerm.js";
import {
  putAdopterSalt, undoAdopterSalt, SaltStoreUnavailableError,
  putAdoptionContact, undoAdoptionContact, AdoptionContactUnavailableError,
} from "./saltStoreClient.js";
import { allocateReference } from "./referenceClient.js";
import { registryLink } from "./registries.js";
import { platformRuleIssueLine } from "../../src/lib/platformRule.js";

export const REPO_OWNER = "GitChainj";
export const REPO_NAME = "primedirective-dev";

export const VALID_PATHS = new Set(["person", "organisation", "ai-system"]);

// The labels createAdoptionIssue applies, derived from VALID_PATHS rather than
// retyped, so a search can never look for a label the code does not apply. Must
// stay equal to ADOPTION_LABELS in scripts/curate-ledger.mjs — a test asserts it.
export const ADOPTION_LABELS = [...VALID_PATHS].map((p) => `adoption-${p}`);

const ADOPTION_PREFIX = "UPD-COVENANT-v1";

// The label a steward adds by hand once an organisation's registration has been
// verified out-of-band. Its presence is what unlocks the org Mark (D6).
export const ORG_VERIFIED_LABEL = "org-verified";
const ORG_PENDING_LABEL = "org-pending-verification";

// Fields the Individual and Founding Venture forms no longer collect, until
// optional details can be removed when an adopter withdraws. They were
// collected only to be published in the ledger issue. The server drops them, so
// a page cached from before the change cannot put them in the confirmation
// link, and the issue builder never reads them.
export const RETIRED_PERSON_FIELDS = Object.freeze([
  "countryRegion", "introducingAI", "introducedAIName", "introducedAIPlatform",
  "optionalAffirmation", "subType",
]);
export function withoutRetiredPersonFields(d) {
  const out = { ...d };
  for (const k of RETIRED_PERSON_FIELDS) delete out[k];
  return out;
}

// Organisation types. "registered-*" types can supply a business number and can
// come to bear OPERATOR; an unregistered group always bears ADOPTER (D1 / D6).
const ORG_TYPE_LABELS = {
  "registered-company": "Registered company / corporation",
  "registered-nonprofit": "Registered nonprofit / charity",
  "government": "Government / public body",
  "unregistered": "Unregistered association or group",
};
export const isRegisteredOrgType = (t) =>
  t === "registered-company" || t === "registered-nonprofit" || t === "government";

function normaliseName(name) {
  return String(name == null ? "" : name).trim().toLowerCase();
}

export function buildAdoptionString({ name, path, date, conscienceVersion }) {
  return [
    ADOPTION_PREFIX,
    normaliseName(name),
    String(path == null ? "" : path).trim(),
    String(date == null ? "" : date).trim(),
    requireConscienceVersion(conscienceVersion),
  ].join("|");
}

export function computeAdoptionHash({ name, path, date, conscienceVersion }) {
  return createHash("sha256")
    .update(buildAdoptionString({ name, path, date, conscienceVersion }), "utf8")
    .digest("hex");
}

function blank(v) {
  return v === undefined || v === null || (typeof v === "string" && v.trim() === "");
}

// The shape rules the signing service applies to a stored contact
// (upd-signing-service server.js CONTACT_FIELDS), checked here first so a
// malformed name or address gets its own message instead of "Nothing was
// published".
const CONTACT_EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CONTACT_NAME_MAX = 200;
function plausibleEmail(v) {
  const s = String(v).trim();
  return s.length <= 254 && CONTACT_EMAIL_RE.test(s);
}
function tooLong(v, max = CONTACT_NAME_MAX) {
  return !blank(v) && String(v).trim().length > max;
}
function line(value) {
  if (blank(value)) return `_(not provided)_`;
  return String(value).trim();
}

// The hashed / displayed identity per path. For a Founding Venture the venture
// name is carried in fullName, so this returns the venture name and the hash
// stays a plain person-path hash (D1). For an organisation it returns the org
// name — the identity the hash and verify page attest (D2).
// The AI path's "Adopter (as recorded)" in the PRIVATE consent record. An
// ordinary AI's name is public anyway; an AI serving a single individual took
// the commitment route, so even the private record withholds its name (it may
// identify the person served) and states why instead.
export const AI_NAME_WITHHELD = "(name withheld — commitment route)";
export function aiConsentRecordName(d) {
  if (d && d.servesSingleIndividual === true) return AI_NAME_WITHHELD;
  const name = d && d.aiName && String(d.aiName).trim();
  return name || null;
}

export function displayName(path, d) {
  if (path === "person") return d.fullName || "Anonymous adopter";
  if (path === "organisation") return d.organisationName || "Unnamed organisation";
  if (path === "ai-system") return d.aiName || "Unnamed AI system";
  return "Adopter";
}

// THE one display condition: the adopter opted to display their name AND it
// passed the offensive-name gate. The ledger's display flag, the name on the
// welcome email's Mark attachment and the welcome email's greeting all follow
// this single function, so they can never disagree. Only the human paths have a
// display choice; an ai-system never sets `display`, so this is false for it.
export function nameIsDisplayed(path, d) {
  if (!d || d.display !== true) return false;
  if (path !== "person" && path !== "organisation") return false;
  return !isBlockedName(displayName(path, d));
}

// Contact email is PRIVATE, like the business number (D3 / integrity-audit F1):
// the public issue never carries it. The address is used for the confirmation
// and welcome emails (sent via Proton SMTP from the submitted form data); an
// organisation's address is also sealed, with its representative and business
// number, as the adoption's private contact (adoptionContactFor) — never the
// public ledger record, and never in the Steward's emails.
function privateNote(value) {
  return blank(value) ? `_(not provided)_` : `Provided — held privately.`;
}

// Individuals and Founding Ventures publish nothing optional: the issue carries
// the commitment note and the private-email note only, the same for both, so
// it reads nothing from the form beyond whether an email was given.
function buildPersonBody(d) {
  return [
    `### Adopter`,
    `Published as a salted commitment (UPD-ADOPTER-v1) — see Verification → Adopter commitment.`,
    ``,
    `### Email`,
    privateNote(d.email),
  ];
}

// Country is public metadata (Addition 2). The business number is PRIVATE (D3):
// the public issue only NOTES that one was provided — the number itself travels
// only in the private steward email.
function orgLocation(d) {
  if (blank(d.country)) return `_(not provided)_`;
  if (d.country === "United States" && !blank(d.usState)) {
    return `United States — ${String(d.usState).trim()}`;
  }
  return String(d.country).trim();
}

function buildOrgBody(d) {
  return [
    `### Adopter`,
    `Published as a salted commitment (UPD-ADOPTER-v1) — see Verification → Adopter commitment.`,
    ``,
    `### Organisation Type`,
    ORG_TYPE_LABELS[d.orgType] || line(d.orgType),
    ``,
    `### Country of Registration`,
    orgLocation(d),
    ``,
    `### Business / Registration Number`,
    blank(d.businessNumber)
      ? `_(not provided)_`
      : `Business number provided — held privately.`,
    ``,
    `### Representative`,
    `**Role:** ${line(d.representativeRole)}`,
    `**Email:** ${privateNote(d.email)}`,
    ``,
    `### Website`,
    line(d.website),
    ``,
    `### Organisation Size`,
    line(d.size),
    ``,
    `### Deploys AI Systems`,
    d.deploysAI ? `Yes` : `No`,
    ...(d.deploysAI ? [
      ``,
      `**Number of AI systems:** ${line(d.aiCount)}`,
      `**Named systems (optional):** ${line(d.aiSystems)}`,
      ``,
      `_By adopting as an organisation, the Covenant applies to every AI system deployed — without exception._`,
    ] : []),
    ``,
    // Governing Regulations §5.3, as a boolean plus the Regulations revision,
    // for the types that can become OPERATOR; the ledger curator reads it back
    // (parsePlatformRuleDeclaration). An unregistered group records nothing.
    ...(isRegisteredOrgType(d.orgType) ? [
      `### Platform Rule`,
      platformRuleIssueLine(d.platformRuleDeclared === true),
      ``,
    ] : []),
    `### Optional Affirmation`,
    line(d.optionalAffirmation),
  ];
}

function buildAIBody(d) {
  const independent = d.submissionType === "independent";
  // R6a: an AI serving a single individual takes the erasable route — its name is
  // published as a salted commitment, never in cleartext here, matching how the
  // person/org bodies withhold their name. The CATEGORY itself ("serves a single
  // individual") is deliberately NOT stated on this public record: the issue is a
  // public GitHub issue, so naming the category would disclose that an individual
  // is served. It stays inferable from the record shape (commitment recipe + DID)
  // and from the salt-store entry that only an erasable adoption has.
  const singleIndividual = d.servesSingleIndividual === true;
  const nameLine = singleIndividual
    ? `**Name:** Published as a salted commitment (UPD-ADOPTER-v1) — see Verification → Adopter commitment.`
    : `**Name:** ${line(d.aiName)}`;
  return [
    `### Submission Type`,
    independent
      ? `**Independent adoption** — this AI system is adopting in its own name.`
      : `**Human-stewarded adoption** — a human steward is registering this AI system on its behalf.`,
    ``,
    `### AI System`,
    nameLine,
    `**Platform / Origin:** ${line(d.platform)}`,
    `**Identity key (did:key):** ${line(d.adopterDid)}`,
    ``,
    `### Brief Statement of Conscience`,
    line(d.briefStatement),
    ``,
    `### Operator`,
    independent
      ? `_(optional — the adoption belongs to the AI)_`
      : `_(operator submitting on behalf of the AI)_`,
    // The operator's name and email are a person's contact details, held
    // privately (Privacy §2.9): sealed at the signing service for the Steward
    // alone (adoptionContactFor), never on this public issue and never in any
    // email. Most of all for a single-individual AI, whose operator is often the
    // very person the commitment route protects.
    `**Name:** ${privateNote(d.stewardName)}`,
    `**Email:** ${privateNote(d.stewardEmail)}`,
    ``,
    `### Optional Affirmation`,
    line(d.optionalAffirmation),
  ];
}

// The 16+ confirmation: a required box on every form a human submits (the
// Individual, Founding Venture and Organisation forms, and the AI form when an
// operator submits). Exactly true, or the adoption is refused. It sits outside
// the consent disclosure and is never published; the private consent record
// notes it.
export const AGE_REQUIRED_MESSAGE = "Please confirm you are 16 or older.";
const ageConfirmed = (d) => d.ageConfirmed === true;

export function validate(path, d) {
  if (path === "person") {
    if (blank(d.fullName)) return "Name is required";
    if (blank(d.email)) return "Email is required";
    if (!ageConfirmed(d)) return AGE_REQUIRED_MESSAGE;
    return null;
  }
  if (path === "organisation") {
    if (blank(d.organisationName)) return "Organisation name is required";
    if (blank(d.orgType) || !ORG_TYPE_LABELS[d.orgType]) return "Organisation type is required";
    if (blank(d.representativeName)) return "Representative name is required";
    if (tooLong(d.representativeName)) return "Representative name must be 200 characters or fewer";
    if (blank(d.representativeRole)) return "Representative role is required";
    if (blank(d.email)) return "Email is required";
    if (!plausibleEmail(d.email)) return "Email must be a valid email address";
    if (blank(d.size)) return "Organisation size is required";
    if (isRegisteredOrgType(d.orgType) && blank(d.country)) return "Country of registration is required";
    if (tooLong(d.country, 200)) return "Country must be 200 characters or fewer";
    if (d.country === "United States" && blank(d.usState)) return "State is required for United States";
    if (isRegisteredOrgType(d.orgType) && tooLong(d.businessNumber, 100)) return "Business number must be 100 characters or fewer";
    if (d.deploysAI && blank(d.aiCount)) return "AI deployment count is required";
    // Governing Regulations §5.3: the Platform Rule declaration is required of
    // the types that can become OPERATOR; an unregistered group is never asked.
    if (isRegisteredOrgType(d.orgType) && d.platformRuleDeclared !== true) return "The Platform Rule declaration is required";
    if (!ageConfirmed(d)) return AGE_REQUIRED_MESSAGE;
    return null;
  }
  if (path === "ai-system") {
    if (blank(d.aiName)) return "AI system name is required";
    if (blank(d.platform)) return "Platform / origin is required";
    // AI identity v1: a key is always required for this path. A keyless record
    // cannot answer a verification challenge, so it could not take part in the
    // trust network the key exists for.
    if (blank(d.adopterDid)) return "An AI identity key (did:key) is required";
    if (!/^did:key:z[1-9A-HJ-NP-Za-km-z]+$/.test(String(d.adopterDid).trim())) return "The AI identity key must be a did:key";
    // Proof-of-possession (R5): the adopter must prove it holds the private key
    // behind the did:key. These are SYNC presence checks only — the signature is
    // verified with async crypto in api/adopt.js, so validate() stays sync.
    if (!d.challenge) return "Proof-of-possession challenge is required";
    if (blank(d.signature)) return "Proof-of-possession signature is required";
    // Optional, but if declared it must be one of the three values. Absent is
    // not an error: it means the conservative default (see keyCustodyFrom).
    if (d.keyCustody !== undefined && d.keyCustody !== null && d.keyCustody !== "" &&
        !KEY_CUSTODY_VALUES.has(String(d.keyCustody).trim())) {
      return "Key custody must be operator_held, self_generated or enclave_attested";
    }
    if (d.submissionType === "steward") {
      if (blank(d.stewardName)) return "Operator name is required";
      if (blank(d.stewardEmail)) return "Operator email is required";
      // A human submits, so the operator confirms they are 16 or older. An
      // independent adoption has no human submitting and is not asked.
      if (!ageConfirmed(d)) return AGE_REQUIRED_MESSAGE;
    } else if (d.submissionType === "independent") {
      if (blank(d.briefStatement)) return "Brief statement of conscience is required";
    } else {
      return "Submission type is required";
    }
    // The operator's contact is optional on the independent path, but when
    // given on either path it must be storable.
    if (tooLong(d.stewardName)) return "Operator name must be 200 characters or fewer";
    if (!blank(d.stewardEmail) && !plausibleEmail(d.stewardEmail)) return "Operator email must be a valid email address";
    return null;
  }
  return "Unknown adoption path";
}

// ── The adoption's private contact ──
// What is sealed at the signing service for the Steward alone (legitimate
// interests, with notice), or null when there is nothing to store:
//   ai-system    -> the operator's name and/or email, only when one was given;
//   organisation -> always: the representative's name and email, the type, the
//                   country, and — for a registered type — the business number
//                   and registry link the Steward needs to verify it.
// The organisation's OWN name is never here: it is the salted, erasable name in
// the salt record. A person adoption has no contact. Values are trimmed.
export function adoptionContactFor(path, d) {
  const t = (v) => (blank(v) ? undefined : String(v).trim());
  if (path === "ai-system") {
    const name = t(d.stewardName);
    const email = t(d.stewardEmail);
    if (!name && !email) return null;
    return { kind: "operator", fields: { ...(name ? { name } : {}), ...(email ? { email } : {}) } };
  }
  if (path === "organisation") {
    const fields = { name: t(d.representativeName), email: t(d.email), org_type: ORG_TYPE_LABELS[d.orgType] || t(d.orgType) };
    if (!blank(d.country)) fields.country = orgLocation(d);
    if (isRegisteredOrgType(d.orgType)) {
      if (t(d.businessNumber)) fields.business_number = t(d.businessNumber);
      if (!blank(d.country)) {
        const registry = registryLink(d.country, d.usState);
        if (registry.label) fields.registry_label = registry.label;
        if (registry.url && /^https:\/\/\S+$/.test(registry.url)) fields.registry_url = registry.url;
      }
    }
    return { kind: "organisation", fields };
  }
  return null;
}

// The registry details the Steward's verification email carries, so the Steward
// can check the organisation in one click. Only for an organisation of a
// registered type (company, nonprofit, public body): a legal entity, never a
// natural person. Every other adopter — an unregistered group, and every
// Founding Venture (sole proprietors and solopreneurs included), which adopts
// on the person path — gets null and keeps the adoption-contact route.
// The same values, by the same rule, already reach the private record through
// adoptionContactFor. Never logged.
export function stewardRegistryDetails(path, d) {
  if (path !== "organisation" || !d || !isRegisteredOrgType(d.orgType)) return null;
  const t = (v) => (blank(v) ? null : String(v).trim());
  const registry = blank(d.country) ? { label: "", url: null } : registryLink(d.country, d.usState);
  return {
    registryLabel: registry.label || null,
    registryUrl: registry.url && /^https:\/\/\S+$/.test(registry.url) ? registry.url : null,
    businessNumber: t(d.businessNumber),
    // §5.3: so verification shows whether the result will be OPERATOR.
    platformRuleDeclared: d.platformRuleDeclared === true,
  };
}

export function buildSections(path, d) {
  if (path === "person") return buildPersonBody(d);
  if (path === "organisation") return buildOrgBody(d);
  return buildAIBody(d);
}

// ── Reference number: taken from the signing service ──
//
// Every adoption reference, on every path, is reserved at the signing service
// (POST /reference): one counter per year, under its writer lock, durable before
// it answers, so two adoptions can never be given the same number. RETIRED in
// this change, and not to be reintroduced: minting a reference from the GitHub
// search count (count + 1, which two concurrent adoptions — or one adoption
// inside the search index's lag — could both be given), the timestamp-form
// fallback used when that search failed (the T form is still READ for records
// that carry it, never issued), and the walk to the next number when the salt
// store already held one. The search count survives only as the floor below.

// The site's own count of adoption issues created in `year` (from 1 January to
// 31 December of that year — the SAME year sent to the allocator, which in early
// January on the confirmation path is the previous year). It is the allocator's
// floor: a safety net that raises a counter seeded too low. Returns undefined
// when the search fails — "unknown", which is never sent as 0.
async function countAdoptionsInYear(octokit, year) {
  try {
    let total = 0;
    for (const label of ADOPTION_LABELS) {
      const q = `repo:${REPO_OWNER}/${REPO_NAME} is:issue label:"${label}" created:${year}-01-01..${year}-12-31`;
      const { data } = await octokit.search.issuesAndPullRequests({ q, per_page: 1 });
      if (!data || !Number.isSafeInteger(data.total_count) || data.total_count < 0) return undefined;
      total += data.total_count;
    }
    return total;
  } catch (err) {
    console.error(`Adoption count for ${year} unavailable; the reference is requested with no floor:`, err && err.message);
    return undefined;
  }
}

// No reference could be reserved (the signing service was unreachable, timed
// out, is not seeded, refused the floor, or answered anything but a well-formed
// 201). Thrown BEFORE anything is written anywhere: nothing public exists.
export class ReferenceUnavailableError extends Error {
  constructor(result) {
    super(`no adoption reference could be reserved: ${result && result.reason}${result && result.detail ? ` (${result.detail})` : ""}`);
    this.name = "ReferenceUnavailableError";
    this.status = result && result.status;
    this.reason = result && result.reason;
    this.detail = result && result.detail;
  }
}

// GitHub ANSWERED with a 4xx and refused to create the issue: nothing public
// exists, and the salt record written for `reference` has been undone. The
// reference itself is not reused — it stays a gap in the sequence. Distinct
// from an unknown outcome (a 5xx, timeout or network error), which is rethrown
// as-is because an issue may exist.
export class IssueNotCreatedError extends Error {
  constructor(reference, status) {
    super(`GitHub refused to create the adoption issue (status ${status})`);
    this.name = "IssueNotCreatedError";
    this.reference = reference;
    this.status = status;
  }
}

// Best-effort idempotency: the confirmation token can be replayed (stateless),
// so before creating an issue look for one that already carries this exact
// adoption hash and reuse it. Search indexing lags a little, so a rapid double
// click can still slip through — the steward de-dupes those rare cases.
// Two guards, both learned from the same failure shape: a match that is not an
// adoption.
//
// 1. SCOPED TO ADOPTION ISSUES. The search was unscoped, so an adoption hash
//    appearing in ANY issue body — a bug report quoting one, a steward's note —
//    counted as a match. Comma-separated labels are an OR in GitHub search.
//
// 2. A MATCH MUST CARRY A READABLE REFERENCE. If it does not, it is treated as
//    NOT a match and the adoption is created. Previously the caller did
//    `extractReference(existing.body) || null` and returned it, so the handler
//    answered 200 with reference: null, issueUrl pointing at an unrelated
//    issue, and NO adoption recorded — a machine adopter would read 200 as
//    success and hold no record. Falling through risks a duplicate row, which a
//    steward can merge; a silent non-adoption cannot be noticed at all.
//
// Returns { issue, reference } or null. Still best-effort: GitHub's search index
// lags, so a rapid double-submit can create two rows. That needs durable state
// to close, and is deliberately left as a known limitation.
async function findExistingByHash(octokit, hash) {
  try {
    const q = `repo:${REPO_OWNER}/${REPO_NAME} is:issue ` +
              `label:${ADOPTION_LABELS.join(",")} in:body "${hash}"`;
    const { data } = await octokit.search.issuesAndPullRequests({ q, per_page: 1 });
    const candidate = data && data.total_count > 0 && data.items && data.items[0];
    if (!candidate) return null;

    const reference = extractReference(candidate.body);
    if (!reference) {
      console.error(
        `Dedup: issue #${candidate.number} carries hash ${hash.slice(0, 12)}… but no ` +
        `readable Reference — not treating it as an existing adoption; creating instead.`,
      );
      return null;
    }
    return { issue: candidate, reference };
  } catch (err) {
    console.error("Dedup search failed (continuing to create):", err && err.message);
  }
  return null;
}

// Create the public GitHub Issue for an adoption and return its facts. The
// adoptionDate is authoritative for the hash and is pinned by the caller (for
// human paths it is the date the confirmation token was minted, so confirming
// later never changes the recorded adoption date).
export async function createAdoptionIssue(octokit, { path, data, adoptionDate, disclosureVersion }, opts = {}) {
  // Injection seam, like octokit: tests pass a fake; production uses the real
  // client. The salt and name travel only through this call.
  const saltStore = opts.saltStore ?? { put: putAdopterSalt, undo: undoAdopterSalt };
  const contacts = opts.contacts ?? { put: putAdoptionContact, undo: undoAdoptionContact };
  const references = opts.references ?? { allocate: allocateReference };
  const adoptionYear = Number(adoptionDate.slice(0, 4));
  const adopterName = displayName(path, data);
  const isAiSystem = path === "ai-system";
  // Offensive-name gate, display-ON only. If the adopter asked to show their name
  // but it hits the blocklist, the adoption still completes — the name is simply
  // not shown and the record keeps its commitment. We never record which word
  // matched or the rejected name; only this boolean leaves the check.
  const wantsDisplay = data.display === true;
  const displayBlocked = wantsDisplay && isBlockedName(adopterName);
  // The same condition every other surface uses (see nameIsDisplayed).
  const effectiveDisplay = nameIsDisplayed(path, data);
  // The adopter's preferences key, returned once by the salt store's PUT (only on
  // the commitment paths that store a record). Threaded out so the welcome email
  // can carry the preferences link; never stored here.
  let prefsKey;
  // R6a (Sana B-3): an AI that serves a single individual takes the ERASABLE
  // route — crypto-erasure parity with the person path. It still keeps its
  // did:key, so the record is a HYBRID: salted commitment in the hashed slot,
  // AND the public identity key below.
  const singleIndividual = isAiSystem && data.servesSingleIndividual === true;

  // THE MINTING SITE: a new adoption is made against the covenant text as it
  // stands today, so this is the one place the constant is passed explicitly.
  // The value is recorded on the row as conscience_version, and every later
  // verification uses that recorded value rather than this constant.
  //
  // An ai-system adoption keeps the legacy name-based hash — its identity is a
  // public key, so its name is not sensitive — UNLESS it serves a single
  // individual, in which case it joins every non-AI path in hashing over a
  // salted commitment (recipe UPD-ADOPT-COMMIT-v1) so the cleartext name never
  // enters the record and can be erased by destroying the salt.
  const useCommitment = !isAiSystem || singleIndividual;
  let adopterCommitment;
  let saltHex;
  let adoptionHash;
  if (!useCommitment) {
    adoptionHash = computeAdoptionHash({
      name: adopterName, path, date: adoptionDate, conscienceVersion: CONSCIENCE_SHA256,
    });
  } else {
    const salt = newSalt(16);
    saltHex = bytesToHex(salt);
    adopterCommitment = await commitAdopterName(adopterName, salt);
    adoptionHash = await computeCommitmentHash({
      adopter_commitment: adopterCommitment, path, date: adoptionDate, conscienceVersion: CONSCIENCE_SHA256,
    });
  }

  const existing = await findExistingByHash(octokit, adoptionHash);
  if (existing) {
    // reference is guaranteed non-null: findExistingByHash refuses a match it
    // cannot read one from. With a fresh salt per non-AI adoption the hash does
    // not collide, so in practice this reuse path is reached only by ai-system.
    return {
      issue: existing.issue,
      reference: existing.reference,
      hash: adoptionHash,
      date: adoptionDate,
      adopterName,
      displayBlocked: false,
      // Same condition as a new issue, so a reused adoption renders the same Mark.
      nameDisplayed: effectiveDisplay,
      reused: true,
    };
  }

  const sections = buildSections(path, data);
  // The reference is reserved AFTER the dedupe above (a repeat of an ordinary AI
  // adoption reuses its existing reference and reserves nothing) and BEFORE the
  // salt PUT. It is final from here: nothing before this point uses it — the
  // sections and the adoption/commitment hash contain no reference — and
  // everything after (the salt record, the issue title and body, the returned
  // result, and so the confirmation response, the claim finalisation and the
  // attestation) reads this one constant. Fail closed: no reference, nothing
  // written anywhere.
  const floor = await countAdoptionsInYear(octokit, adoptionYear);
  const reserved = await references.allocate(floor === undefined ? { year: adoptionYear } : { year: adoptionYear, floor });
  if (!reserved || !reserved.ok) {
    console.error(`No adoption reference reserved for ${adoptionYear} — nothing published:`, reserved && reserved.reason, reserved && reserved.detail ? `(${reserved.detail})` : "");
    throw new ReferenceUnavailableError(reserved);
  }
  const reference = reserved.reference;

  // Fail closed: the salt must be durably stored under the signing key's custody
  // BEFORE any public record exists. If the store is unreachable, nothing is
  // published — the caller turns this into a try-again response. Never a
  // cleartext fallback.
  if (useCommitment) {
    // Opt-in selections + the 12-month expiry travel with the name and salt.
    // email is sent ONLY when a reminder or updates opt-in needs it; display and
    // the term need no address. (The AI single-individual path sends neither.)
    const wantsEmail = data.remind === true || data.updates === true;
    const stored = await saltStore.put({
      reference, name: adopterName, saltHex,
      expires: expiresFromDate(adoptionDate),
      remind: data.remind === true,
      updates: data.updates === true,
      display: effectiveDisplay,
      email: wantsEmail ? data.email : undefined,
      disclosureVersion,
    });
    // A 409 means a reference the allocator has just reserved already has a
    // salt record. That should never happen — a counter restored or seeded too
    // low would cause it — so it fails closed, loudly, by reference only.
    if (!stored.ok && stored.status === 409) {
      console.error(`REFERENCE COLLISION: ${reference} already has a salt record — the allocator issued a number that is already in use; nothing published. Check the counter and re-run seed-references.`);
    }
    if (!stored.ok) throw new SaltStoreUnavailableError(stored);
    prefsKey = stored.prefsKey;
  }

  // Fail closed, likewise: the adoption's private contact (an AI's operator, an
  // organisation's representative) is sealed at the signing service BEFORE any
  // public record exists, or nothing is published. If it is refused, the salt
  // record written just above is undone, so nothing unpublished is left behind.
  const contact = adoptionContactFor(path, data);
  let contactStored = false;
  if (contact) {
    const put = await contacts.put({
      reference, kind: contact.kind, expires: expiresFromDate(adoptionDate), fields: contact.fields,
    });
    if (!put || !put.ok) {
      if (put && put.status === 409) {
        console.error(`CONTACT COLLISION: ${reference} already has a contact — the allocator issued a number that is already in use; nothing published. Check the counter and re-run seed-references.`);
      }
      if (useCommitment) await undoSaltAfterRefusal(saltStore, reference, "the contact store refused");
      throw new AdoptionContactUnavailableError(put);
    }
    contactStored = true;
  }

  const baseBody = [
    ...sections,
    ``,
    `### Affirmation`,
    `- [x] I have read and I adopt the Covenant in full.`,
    ``,
    `---`,
    ``,
    `**Public ledger.** This issue is the public, verifiable record of the adoption. By submitting, the adopter accepts that this record is part of the project's transparent ledger.`,
    ``,
    `**Anonymisation.** The adopter may request anonymisation at any time by contacting human@primedirective.dev — personal details and adoption are removed; the record is preserved.`,
    ``,
    `**Conscience Mark revocation.** If an AI system adopted under this Covenant is found to act against it, the associated Conscience Mark may be revoked.`,
  ];

  // The Verification block the ledger curator parses. These exact labels are the
  // curator's parse contract. Composed from independent parts so all THREE shapes
  // share one definition and the two pre-R6a shapes are emitted byte-for-byte:
  //   legacy ai-system  → name hash + the AI identity lines
  //   person/org        → salted commitment + recipes (no identity lines)
  //   single-individual AI (R6a) → salted commitment + recipes AND the identity
  //                                lines, so it is erasable yet still challengeable
  const hashIdentityLines = useCommitment
    ? [
        `- **Adopter commitment:** ${adopterCommitment}`,
        `- **Commitment recipe:** UPD-ADOPTER-v1`,
        `- **Hash recipe:** ${COMMITMENT_RECIPE}`,
        `- **Adoption hash:** ${adoptionHash}`,
      ]
    : [
        `- **Adoption hash (SHA-256):** \`${adoptionHash}\``,
      ];
  // AI identity facts, public by nature (a public key and a disclosure of who
  // holds it); none is hashed. Present for every ai-system path, including the
  // single-individual route — the AI keeps its key even when its name is erasable.
  const aiIdentityLines = (isAiSystem && data.adopterDid)
    ? [
        `- **Adopter DID:** ${data.adopterDid}`,
        `- **Key custody:** ${keyCustodyFrom(data)}`,
        `- **Comprehension:** ${COMPREHENSION_V1}`,
      ]
    : [];
  const verification = [
        `## Verification`,
        `- **Reference:** ${reference}`,
        `- **Adoption date:** ${adoptionDate}`,
        `- **Path:** ${path}`,
        ...hashIdentityLines,
        `- **Conscience version (SHA-256):** \`${CONSCIENCE_SHA256}\``,
        ...aiIdentityLines,
      ];

  const issueBody = [
    ...baseBody,
    ``,
    `---`,
    ``,
    ...verification,
    ``,
    `_Anyone can verify this adoption at conscience.wiki/verify/${reference} — the hash is recomputed in-browser from these facts._`,
  ].join("\n");

  const labels = [`adoption-${path}`];
  if (path === "organisation" && isRegisteredOrgType(data.orgType)) {
    labels.push(ORG_PENDING_LABEL);
  }

  let issue;
  try {
    ({ data: issue } = await octokit.issues.create({
      owner: REPO_OWNER,
      repo: REPO_NAME,
      // The title carries the name ONLY when the name is public (legacy ai-system).
      // Every commitment route — person, organisation, and the single-individual AI
      // (R6a) — uses the reference, so an erasable name never appears in the title.
      title: useCommitment ? `Adoption (${path}): ${reference}` : `Adoption (${path}): ${adopterName}`,
      body: issueBody,
      labels,
      assignees: ["GitChainj"],
    }));
  } catch (err) {
    // Only a 4xx ANSWER means "refused, nothing created": GitHub responded and
    // rejected the request, so no issue exists. Undo our own salt write so the
    // reference is free and no unpublished personal data is left, then report it
    // as not created. Everything else is an UNKNOWN outcome — a 5xx can be
    // returned after the issue was created, and a timeout or network error has
    // no answer at all — so nothing is undone and the error is rethrown unchanged.
    if (err && err.response && err.status >= 400 && err.status < 500) {
      if (useCommitment) await undoSaltAfterRefusal(saltStore, reference, "GitHub refused the issue");
      if (contactStored) {
        const undone = typeof contacts.undo === "function"
          ? await contacts.undo(reference)
          : { ok: false, reason: "no_undo" };
        if (!undone || !undone.ok) {
          console.error(`Contact for ${reference} could not be undone after GitHub refused the issue (${undone && undone.reason}); a retry takes a fresh reference, and this contact awaits the steward.`);
        }
      }
      throw new IssueNotCreatedError(reference, err.status);
    }
    throw err;
  }

  // nameDisplayed: nameIsDisplayed() for this adoption. The confirmation page
  // uses it to decide whether the Mark attached to the welcome email carries the
  // name.
  const result = { issue, reference, hash: adoptionHash, date: adoptionDate, adopterName, displayBlocked, nameDisplayed: effectiveDisplay, prefsKey, reused: false };
  // Every commitment route returns its salt + commitment so the adopter can save
  // the salt (it is what erasure destroys) — person, organisation, AND the
  // single-individual AI (R6a). A legacy ai-system has none.
  if (useCommitment) {
    result.adopterCommitment = adopterCommitment;
    result.saltHex = saltHex;
    result.hashRecipe = COMMITMENT_RECIPE;
  }
  return result;
}

// Undo this adoption's just-written salt record because nothing public will be
// created for it. A failure is logged by reference only; the record then awaits
// the steward, and a retry takes a fresh reference.
async function undoSaltAfterRefusal(saltStore, reference, why) {
  const undone = typeof saltStore.undo === "function"
    ? await saltStore.undo(reference)
    : { ok: false, reason: "no_undo" };
  if (!undone || !undone.ok) {
    console.error(`Salt record for ${reference} could not be undone after ${why} (${undone && undone.reason}); a retry takes a fresh reference, and this record awaits the steward.`);
  }
}

function extractReference(body) {
  const m = String(body || "").match(/\*\*Reference:\*\*\s*(UPD-[0-9A-Za-z-]+)/);
  return m ? m[1] : null;
}
