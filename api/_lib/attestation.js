// api/_lib/attestation.js — signed attestation issuance.
//
// ── The switch ──
// Every new adoption is attested. Issuance makes its outbound call only when ALL
// THREE of these are set, as they are in production from launch:
//
//   UPD_ATTESTATION_ENABLED=1
//   UPD_SIGNING_SERVICE_URL=https://…     (no default, no localhost fallback)
//   UPD_SIGNING_SERVICE_TOKEN=…           (the service's UPD_SERVICE_TOKEN)
//
// With any one missing, nothing is attested and every response says
// foundation_attestation: not_issued — the adoption itself stands either way.
// attestationEnabled() is the single switch; there is no second place to audit.
//
// ── What it does NOT touch ──
// The adoption hash and the public ledger record are untouched. The hash stays
// SHA-256("UPD-COVENANT-v1|name|path|date|conscience-hash"), and the ledger issue
// body is written and created before this is ever called. A v2 attestation has no
// field for the adoption hash (additionalProperties: false), so the two artefacts
// are independent: the ledger proves the record is unaltered, the attestation
// proves the Foundation signed a statement. They are linked only by
// verification_url pointing at the reference's verify page.
//
// ── All three paths ──
// AI identity v1 un-deferred the ai-system path: an AI adoption now carries the
// adopter's own did:key, so adopter_public_key_fingerprint is derived from a real
// key rather than guessed, and the two autonomy-gradient axes (key_custody,
// comprehension) are recorded with it.

import { createHash, createPublicKey } from "node:crypto";
import { isDidKey, rawPublicKeyFromDidKey, spkiPemFromRawPublicKey } from "../../src/lib/didKey.js";
// Axis B from the leaf module. Imported, not re-exported: one definition and one
// import path, so no consumer can reach it by two routes.
import { COMPREHENSION_V1, keyCustodyFrom } from "./autonomyGradient.js";
// The one 12-month rule, shared with the ledger row and the salt store, so the
// attestation's not_after can never disagree with the adoption's `expires`.
import { expiresFromDate } from "../../src/lib/adoptionTerm.js";

const V2_SCHEMA = "https://primedirective.dev/schemas/ai-conscience/v2";
const TIMEOUT_MS = 6000;
const ADOPTER_COMMITMENT_RE = /^sha256-salted:[0-9a-f]{64}$/;

// ── Covenant version anchors ──
//
// Four flat fields, two pairs. Each pair is a semantic edition plus a byte-exact
// anchor, kept separate so any verifier parses them with plain JSON and no
// custom unpacking.
//
// The SEMANTIC version records the Steward's judgment of substantive-versus-typo,
// which a hash cannot express. Bump only on a ratified substantive amendment.
//
// The HASH is the tamper anchor and maintains itself: "sha256:" plus the first 8
// bytes of the SHA-256 of that section of public/api/covenant.md, lowercase hex.
// A section runs from its "## " heading up to (not including) the next "## ".
//
//   "## The Five Universal Truths"      → 1278 chars
//   "## The Directive — Seven Articles" → 7493 chars
//
// test/attestation.test.js recomputes both from covenant.md. On mismatch it
// WARNS — "text changed: decide substantive bump vs typo" — rather than failing,
// so a typo fix never breaks the build; the decision stays a human one.
export const TRUTHS_SECTION_HEADING = "## The Five Universal Truths";
export const ARTICLES_SECTION_HEADING = "## The Directive — Seven Articles";

export const TRUTHS_VERSION = "1.0";
export const ARTICLES_VERSION = "1.0";
export const TRUTHS_VERSION_HASH = "sha256:9423f8f088c0a3d1";
export const ARTICLES_VERSION_HASH = "sha256:3b3e45b499860702";

// The derivation itself, exported so the drift check can prove the anchors above
// still match the canonical text. Pure: takes the text, returns the two anchors.
export function deriveVersionHashes(covenantText) {
  const section = (heading) => {
    const i = covenantText.indexOf(heading);
    if (i === -1) return null;
    const rest = covenantText.slice(i + heading.length);
    const j = rest.search(/\n## /);
    return heading + (j === -1 ? rest : rest.slice(0, j));
  };
  const anchor = (text) =>
    text === null
      ? null
      : `sha256:${createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16)}`;
  return {
    truths_version_hash: anchor(section(TRUTHS_SECTION_HEADING)),
    articles_version_hash: anchor(section(ARTICLES_SECTION_HEADING)),
  };
}

// ── The flag ──
export function attestationEnabled(env = process.env) {
  return (
    env.UPD_ATTESTATION_ENABLED === "1" &&
    typeof env.UPD_SIGNING_SERVICE_URL === "string" && env.UPD_SIGNING_SERVICE_URL.length > 0 &&
    typeof env.UPD_SIGNING_SERVICE_TOKEN === "string" && env.UPD_SIGNING_SERVICE_TOKEN.length > 0
  );
}

// ── The ai-system path ──
//
// v2.json requires adopter_public_key_fingerprint when adoption_path is
// "ai-system". Until AI identity v1 that field had no source and this module
// refused the path rather than guess at it; now the adoption collects the
// adopter's did:key, so the fingerprint is derived from a key the adopter can be
// challenged to prove it holds.
//
// The remaining honest limit, stated rather than papered over: a signature proves
// control of a key, not that the AI rather than its operator controls it. That is
// exactly what key_custody discloses.
export const AI_KEY_REQUIRED =
  "an ai-system adoption requires the adopter's did:key — a keyless record cannot answer a verification challenge";

// An ai-system subject is EITHER its public name OR a salted commitment (an AI
// serving a single individual, R6a) — never both, never neither. Both would sign
// the very name the ledger withholds; neither leaves the document no subject.
export const AI_SUBJECT_EXACTLY_ONE =
  "an ai-system attestation takes exactly one of adopterName or adopterCommitment";

// The ONE host for everything an attestation names: its intermediate
// certificate, verify page, revocation list and transparency log, and the
// public address that serves the document itself. One constant, so the
// document and the responses that point at it can never name different hosts.
export const ATTESTATION_BASE = "https://conscience.wiki";

// Governing Regulations §4.7(b): a machine-readable Attestation carries the
// reference to the Regulations in a URL field (schema v2.2,
// governing_regulations_url). The permanent address of the Regulations page, on
// www — the host that serves pages (the apex redirects to it). It never changes
// once an attestation carries it.
export const GOVERNING_REGULATIONS_URL = "https://www.primedirective.dev/governing-regulations";

// The public URL that serves the latest signed attestation for a reference
// (api/attestation.js, rewritten from /attestation/<reference>).
export function attestationUrl(reference) {
  return `${ATTESTATION_BASE}/attestation/${reference}`;
}

export function pathSupported(adoptionPath) {
  return adoptionPath === "person" || adoptionPath === "organisation" || adoptionPath === "ai-system";
}

// ── The fingerprint, by the one rule ──
//
// Identical to upd-signing-service/src/fingerprint.js: SPKI DER → SHA-256 →
// first 8 bytes, lowercase hex. Reached here from a did:key via the shared
// helper in src/lib/didKey.js, whose test asserts every implementation agrees
// on a known key. Synchronous on purpose: node:crypto rather than crypto.subtle,
// so the payload builder stays a plain function.
export function fingerprintFromDid(did) {
  const pem = spkiPemFromRawPublicKey(rawPublicKeyFromDidKey(did));
  const der = createPublicKey(pem).export({ type: "spki", format: "der" });
  return createHash("sha256").update(der).digest("hex").slice(0, 16);
}

// ── The autonomy gradient ──
//
// Axis A, key custody, is a DISCLOSURE and not a ranking: an adoption whose key
// is held for it by a named, answerable party is operator_held, which is full
// baseline trust. An AI that generated and holds its own key is self_generated.
// enclave_attested is designed for, not built.
//
// It is read from the adopter's DECLARATION via keyCustodyFrom(), the same
// function the ledger issue body and the adopt response use, so a signed
// statement cannot claim a different custody than the public record it refers
// to. It is never inferred from submissionType: that was keyCustodyFor(), which
// answered "who submitted?" and reported it as "who holds the key?" — two
// independent axes. Retired 2026-10-14, before this layer was ever activated.

// Server-side mirror of identityClassFor in src/AdoptConsent.jsx. Duplicated
// rather than imported because api/ cannot import a client .jsx module. Used
// only as a fallback: the authoritative value is the class the adopter was shown
// at the point of consent, which travels in the confirmation token.
export function identityClassForPath(adoptionPath) {
  return adoptionPath === "organisation" ? "organizational" : "public_name";
}

// ── The unsigned v2 document ──
//
// Exactly the fields the signing service expects, and none of the four it sets
// itself (signature, signed_at, public_key_fingerprint, signature_algorithm) —
// supplying any of those is a 400 by design.
//
// The four URLs it names are all on ATTESTATION_BASE: the intermediate
// certificate (a static file from the key ceremony), the verify page, and the
// revocation list and transparency log (republished from the signing service by
// api/revocations.js and api/attestations-log.js). The signed document itself is
// served at attestationUrl(reference).
//
// facts carries keyCustody — the adopter's own declaration, as submitted and as
// written to the ledger. submissionType is deliberately NOT destructured here:
// nothing in this payload derives from it, and leaving it unread is what stops
// the retired inference creeping back.
export function buildUnsignedAttestation(facts) {
  const {
    reference,
    adopterName,
    adopterCommitment,
    adoptionDate,
    adoptionPath,
    identityClass,
    adopterDid,
  } = facts;
  if (!pathSupported(adoptionPath)) throw new Error(`unsupported adoption path: ${adoptionPath}`);
  const isAiSystem = adoptionPath === "ai-system";
  // An AI adoption without a key cannot be attested: v2 requires the fingerprint
  // for this path, and a record that cannot answer a challenge cannot take part
  // in the network the key exists for.
  if (isAiSystem && !isDidKey(adopterDid)) throw new Error(AI_KEY_REQUIRED);
  // The subject is chosen by whether a commitment was SUPPLIED, not by path:
  // every erasable record — person, organisation, and the single-individual AI —
  // publishes a salted commitment (UPD-ADOPTER-v1) and never the cleartext name.
  // The builder takes a precomputed commitment and never sees a salt; a missing
  // or malformed one fails closed rather than falling back to the name.
  const hasCommitment = adopterCommitment != null && String(adopterCommitment) !== "";
  if (!isAiSystem && !ADOPTER_COMMITMENT_RE.test(String(adopterCommitment || ""))) {
    throw new Error("adopter_commitment is required on non-AI paths (UPD-ADOPTER-v1)");
  }
  if (isAiSystem) {
    const hasName = adopterName != null && String(adopterName).trim() !== "";
    if (hasName === hasCommitment) throw new Error(AI_SUBJECT_EXACTLY_ONE);
    if (hasCommitment && !ADOPTER_COMMITMENT_RE.test(String(adopterCommitment))) {
      throw new Error("adopter_commitment is malformed (UPD-ADOPTER-v1)");
    }
  }
  // not_after is the adoption's own `expires`, live through the whole expiry day
  // (the same boundary liveness.js uses). No expiry, no attestation: a signed
  // statement with no end would outlive the 12-month term it describes.
  const expires = expiresFromDate(adoptionDate);
  if (!expires) throw new Error(`not_after cannot be derived from adoption date ${JSON.stringify(adoptionDate)}`);

  const base = ATTESTATION_BASE;
  // The key and the gradient appear only for the path they describe.
  const identity = isAiSystem
    ? {
        adopter_public_key_fingerprint: fingerprintFromDid(adopterDid),
        adopter_did: String(adopterDid).trim(),
        key_custody: keyCustodyFrom(facts),
        comprehension: COMPREHENSION_V1,
      }
    : {};
  // A commitment, when supplied, always wins the subject slot. Only an ai-system
  // that does not serve a single individual keeps its cleartext name (its
  // identity is a public key, not a person).
  const subject = hasCommitment
    ? { adopter_commitment: adopterCommitment }
    : { adopter: adopterName };
  return {
    schema: V2_SCHEMA,
    status: "adopted",
    mark: "certified-ai-conscience",
    reference,
    ...subject,
    adopted_date: adoptionDate,
    not_after: `${expires}T23:59:59Z`,
    truths_version: TRUTHS_VERSION,
    truths_version_hash: TRUTHS_VERSION_HASH,
    articles_version: ARTICLES_VERSION,
    articles_version_hash: ARTICLES_VERSION_HASH,
    adoption_path: adoptionPath,
    adopter_identity_class: identityClass,
    // Every attestation is issued at adoption, before any check of who the
    // adopter is (an organisation's org-verified label, if it comes, comes
    // later), so none may imply one. v2.2; the only value issued today.
    adopter_identity_verification: "self_declared",
    // §4.7(b): what this attestation certifies, and its limits.
    governing_regulations_url: GOVERNING_REGULATIONS_URL,
    ...identity,
    intermediate_cert_url: `${base}/.well-known/ai-conscience-intermediate.cert.json`,
    verification_url: `${base}/verify/${reference}`,
    revocation_check_url: `${base}/revocations.json`,
    transparency_log_url: `${base}/attestations.log`,
  };
}

// ── The call ──
//
// Never throws: every failure is a reason string, because the adoption is already
// recorded by the time this runs and must not be undone by a signing hiccup.
// Timeout-bounded so a hung service cannot exhaust the function. The token never
// appears in a return value or a log line.
export async function requestAttestation(unsigned, env = process.env) {
  if (!attestationEnabled(env)) return { ok: false, reason: "disabled" };

  const url = env.UPD_SIGNING_SERVICE_URL.replace(/\/+$/, "") + "/issue";
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.UPD_SIGNING_SERVICE_TOKEN}`,
      },
      body: JSON.stringify(unsigned),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    const text = await res.text();
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* non-JSON error body */ }

    if (res.status === 201 && parsed && parsed.signature) {
      return { ok: true, attestation: parsed };
    }
    const detail = parsed && (parsed.error || parsed.details);
    return {
      ok: false,
      reason: `HTTP ${res.status}`,
      detail: detail ? JSON.stringify(detail) : undefined,
    };
  } catch (err) {
    const timedOut = err && (err.name === "TimeoutError" || err.name === "AbortError");
    return { ok: false, reason: timedOut ? "timeout" : `network: ${err && err.message}` };
  }
}

// What the call sites use: build, request, and never throw. Returns the same
// shape as requestAttestation, with reason "unsupported-path" for an unknown path.
export async function issueAttestation(facts, env = process.env) {
  if (!attestationEnabled(env)) return { ok: false, reason: "disabled" };
  if (!pathSupported(facts.adoptionPath)) return { ok: false, reason: "unsupported-path" };
  let unsigned;
  try {
    unsigned = buildUnsignedAttestation(facts);
  } catch (err) {
    return { ok: false, reason: `build: ${err && err.message}` };
  }
  return requestAttestation(unsigned, env);
}
