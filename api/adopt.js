// api/adopt.js — step 1 of adoption.
//
// AI self-adoption (Article VI) keeps its original one-step flow: the ledger
// issue is created immediately, because an independent AI adoption may have no
// email to confirm through.
//
// Human paths (Individual / Founding Venture → person, Organisation) use the
// two-step confirmation flow (D4): this endpoint validates, pins the adoption
// date, mints a 24h HMAC token carrying the submission, and emails a
// confirmation link. No ledger issue is created until api/adopt-confirm.js.

import { Octokit } from "@octokit/rest";
import {
  VALID_PATHS, validate, createAdoptionIssue, aiConsentRecordName, IssueNotCreatedError,
  ReferenceUnavailableError, nameIsDisplayed, displayName, withoutRetiredPersonFields,
} from "./_lib/adoptionCore.js";
import { CONSCIENCE_SHA256 } from "../src/lib/conscienceVersion.js";
import { isBlockedName } from "../src/lib/displayNameFilter.js";
// Both gradient axes come straight from the leaf module that defines them.
import { keyCustodyFrom, COMPREHENSION_V1 } from "./_lib/autonomyGradient.js";
import { signToken } from "./_lib/adoptToken.js";
import { sendConfirmationEmail, sendConsentRecordEmail, sendAttestationRecordEmail, SITE_URL } from "./_lib/email.js";
import { attestationEnabled, issueAttestation, identityClassForPath, attestationUrl } from "./_lib/attestation.js";
import { clientIp } from "./_lib/rateLimit.js";
import { createDurableRateLimiter } from "./_lib/rateLimitDurable.js";
import { verifyAdoptionPossession, CHALLENGE_TTL_MS } from "./adopt-challenge.js";
import { claimIdForChallenge, serviceClaims, issueNumberFrom } from "./_lib/confirmClaim.js";
import { SaltStoreUnavailableError, AdoptionContactUnavailableError } from "./_lib/saltStoreClient.js";

// ── Rate limiting ──
//
// The published adoption contract advertises 20/min per source, and until now
// this endpoint enforced nothing — a protection claimed but not delivered.
//
// Applied to EVERY path, not just the machine one. Honest use needs a single
// request: an AI adopts once, and a human adopts once. On the human paths the
// endpoint also sends a confirmation email, so an unlimited endpoint would be a
// way to send mail at someone else's address. It is also the guard against
// rapid re-adoption: the ledger is idempotent within a UTC day, but a loop
// across days would otherwise be free.
//
// Durable store here, in-memory on /api/verify-challenge (decision D1): this
// endpoint's writes are PERMANENT public ledger rows, so its limit should hold
// across serverless instances rather than resetting on every cold start. It
// runs in-memory until a KV store is provisioned and activates itself when the
// env vars appear — see api/_lib/rateLimitDurable.js for the modes and the
// fail-open policy.
const limiter = createDurableRateLimiter({
  max: 20,
  windowMs: 60 * 1000,
  prefix: "adopt",
});

// Exported so the published contract can be tested against the real string
// rather than against a guess at it.
export const RATE_LIMIT_MESSAGE =
  "Too many requests. Adoption is a one-time act and needs a single request; " +
  "if you are a legitimate high-volume adopter or hub, contact " +
  "human@primedirective.dev for a raised limit.";

export const NOTHING_PUBLISHED_MESSAGE = "Nothing was published. Please try again.";
export const OUTCOME_UNKNOWN_MESSAGE =
  "Your adoption is being recorded, but its outcome is not yet known. Do not submit again: check the public ledger for your adoption, or write to human@primedirective.dev with the time you submitted.";

// deps (tests only): newOctokit, verifyPossession, saltStore, contacts, references, claims,
// attestationEnabled, issueAttestation. Production uses the defaults.
export function makeAdoptHandler(deps = {}) {
  const newOctokit = deps.newOctokit || (() => new Octokit({ auth: process.env.GITHUB_TOKEN }));
  const verifyPossession = deps.verifyPossession || verifyAdoptionPossession;
  const attestEnabled = deps.attestationEnabled || attestationEnabled;
  const attest = deps.issueAttestation || issueAttestation;
  const issueOpts = {
    ...(deps.saltStore ? { saltStore: deps.saltStore } : {}),
    ...(deps.contacts ? { contacts: deps.contacts } : {}),
    ...(deps.references ? { references: deps.references } : {}),
  };
  return async function handler(req, res) {
  const claims = deps.claims || serviceClaims();
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  // The 429 body names no internals — not the mode, not the store, not the
  // counter. Which mode a refusal was decided in is logged, never served.
  const source = clientIp(req);
  const limit = await limiter.check(source);
  if (limit.limited) {
    res.setHeader("Retry-After", String(limit.retryAfterSeconds));
    return res.status(429).json({ error: RATE_LIMIT_MESSAGE });
  }

  const body = req.body || {};
  const { path, affirmation, tier, consent, ...posted } = body;
  // Individuals and Founding Ventures: the optional fields the forms no longer
  // collect are dropped here, so they never enter the confirmation link.
  const data = path === "person" ? withoutRetiredPersonFields(posted) : posted;

  if (!VALID_PATHS.has(path)) {
    return res.status(400).json({ error: "Invalid adoption path" });
  }
  if (affirmation !== true) {
    return res.status(400).json({ error: "Affirmation is required to enter the Covenant" });
  }
  // Consent to the public record is the lawful basis for creating it.
  if (!consent || consent.granted !== true || !consent.at || !consent.disclosureVersion) {
    return res.status(400).json({ error: "Consent to the public record is required to adopt" });
  }
  // servesSingleIndividual sends an AI down the erasable route and past the
  // cleartext name gate, so only a real boolean may be sent. Absent means No.
  if (data.servesSingleIndividual !== undefined && typeof data.servesSingleIndividual !== "boolean") {
    return res.status(400).json({ error: "servesSingleIndividual must be true or false" });
  }
  const validationError = validate(path, data);
  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  // The server's UTC date is authoritative and is pinned here so that, for the
  // two-step flow, confirming later never changes the recorded adoption date.
  const adoptionDate = new Date().toISOString().slice(0, 10); // YYYY-MM-DD (UTC)

  // ── AI self-adoption: create the ledger issue now ──
  if (path === "ai-system") {
    // Offensive-name gate. An AI that does NOT serve a single individual
    // publishes its name in CLEARTEXT on the public ledger (title + body); it has
    // no display opt-in to fall back on, so a blocked name cannot be hidden — the
    // adoption is REJECTED. (A single-individual AI publishes a salted commitment
    // instead, so its name never appears and is not gated.) 400 with a machine-
    // readable code, since AIs adopt through the API. We never return the matched
    // word or log the rejected name.
    if (data.servesSingleIndividual !== true && isBlockedName(data.aiName)) {
      return res.status(400).json({
        error: "This name cannot be recorded on the public ledger. You may adopt again under a different name. If you think this is a mistake, write to privacy@primedirective.dev.",
        code: "offensive_name",
      });
    }

    // Proof-of-possession (R5): the adopter must prove it controls the private
    // key behind its did:key before any public record exists. validate() already
    // presence-checked challenge + signature; this is the async crypto gate.
    // Fail closed — a failed or unconfigured proof records nothing.
    const pop = await verifyPossession({
      challenge: data.challenge, signature: data.signature, did: data.adopterDid,
    });
    if (!pop.ok) {
      if (pop.reason === "not_configured") {
        return res.status(503).json({ error: "Proof-of-possession is not configured." });
      }
      return res.status(400).json({ error: "Proof of key possession failed.", reason: pop.reason });
    }

    // ── Single-use challenge: claim before anything public. Fail closed. ──
    // The same {challenge, signature} replayed within the challenge's five
    // minutes must not create a second adoption. The claim lives in the
    // confirmation-claim store at the signing service, keyed by an HMAC over the
    // MAC the server RECOMPUTED during verification (pop.mac) — never the
    // client's spelling of it, which several encodings satisfy. A repeat returns
    // the FIRST adoption's stored facts only — never anything from the replayed
    // request beyond the did, which the challenge's MAC binds.
    let claimId;
    try { claimId = claimIdForChallenge(pop.mac); } catch {
      return res.status(503).json({ error: "adoption_unavailable", message: NOTHING_PUBLISHED_MESSAGE });
    }
    const claimed = await claims.claim(claimId, Date.parse(data.challenge.issued_at) + CHALLENGE_TTL_MS);
    if (!claimed.ok) {
      console.error("Adoption challenge guard unavailable — nothing created:", claimed.reason);
      return res.status(503).json({ error: "adoption_unavailable", message: NOTHING_PUBLISHED_MESSAGE });
    }
    if (claimed.status === 410) {
      return res.status(400).json({ error: "Proof of key possession failed.", reason: "expired" });
    }
    if (claimed.status === 200) {
      const state = claimed.json && claimed.json.state;
      if (state === "done" && claimed.json.result) {
        return res.status(200).json(repeatAdoptionBody(claimed.json.result, data.adopterDid));
      }
      if (state === "pending") return res.status(409).json({ error: "adoption_in_progress" });
      if (state === "void") return res.status(410).json({ error: "adoption_erased" });
    }
    if (claimed.status !== 201) {
      console.error("Adoption challenge guard gave an unexpected answer — nothing created:", claimed.status);
      return res.status(503).json({ error: "adoption_unavailable", message: NOTHING_PUBLISHED_MESSAGE });
    }

    try {
      const octokit = newOctokit();
      let created;
      try {
        created = await createAdoptionIssue(octokit, {
          path, data, adoptionDate,
        }, issueOpts);
      } catch (createErr) {
        // Nothing public was written (no reference could be reserved, the salt
        // store or the contact store refused, or GitHub answered a 4xx and
        // created nothing): release the claim so the same challenge can be
        // retried within its five minutes. Any other failure leaves it pending —
        // an issue may exist, so a retry must not create.
        if (createErr instanceof ReferenceUnavailableError || createErr instanceof SaltStoreUnavailableError || createErr instanceof AdoptionContactUnavailableError || createErr instanceof IssueNotCreatedError) {
          const released = await claims.release(claimId);
          if (!released.ok || released.status !== 204) {
            console.error("Adoption challenge claim could not be released; it clears when the challenge expires.");
          }
        }
        throw createErr;
      }
      const { issue, reference, hash, date, adopterCommitment } = created;

      // Finalise the claim with the public result before any side effect, so a
      // repeat finds it. A failure never undoes the adoption: the claim stays
      // pending and a repeat gets 409, never a duplicate.
      const finalized = await claims.finalize(claimId, {
        reference,
        issue_url: issue.html_url,
        date,
        name_displayed: false,
        display_blocked: false,
        hash,
        ...(adopterCommitment ? { adopter_commitment: adopterCommitment } : {}),
      });
      if (!finalized.ok || finalized.status !== 200) {
        console.error(`Adoption challenge claim not finalised for ${reference} (adoption recorded):`, finalized.ok ? finalized.status : finalized.reason);
      }
      // Signed attestation for this AI adoption — issued whenever all three
      // attestation variables are set, as they are in production. The ledger
      // record above is already final; this is strictly additional and may never
      // undo it, so a failure leaves the response saying not_issued. AI identity
      // v1 supplies the did:key that makes the v2 ai-system conditional
      // satisfiable. The signed document, when one is issued, goes back to the
      // adopter in the response below and is served publicly at its
      // attestation_url.
      let attestationIssued = false;
      let issuedAttestation;
      if (attestEnabled()) {
        try {
          const result = await attest({
            reference,
            // An AI serving a single individual took the erasable commitment
            // route (R6a), so its attestation carries the commitment and NOT the
            // name the ledger withholds. Exactly one of the two is ever passed.
            ...(adopterCommitment
              ? { adopterCommitment }
              : { adopterName: data.aiName }),
            adoptionDate: date,
            adoptionPath: path,
            identityClass: (consent && consent.identityClass) || identityClassForPath(path),
            adopterDid: data.adopterDid,
            // The adopter's DECLARED custody, passed through so the attestation
            // states the same Axis A as the ledger row. Never inferred from
            // submissionType — that was the retired keyCustodyFor().
            keyCustody: data.keyCustody,
            submissionType: data.submissionType,
          });
          if (result.ok) {
            attestationIssued = true;
            issuedAttestation = result.attestation;
            await sendAttestationRecordEmail({ reference, attestation: result.attestation });
          } else {
            console.error("Attestation not issued:", result.reason, result.detail || "");
          }
        } catch (attErr) {
          console.error("Attestation step failed (adoption still recorded):", attErr && attErr.message);
        }
      }

      // Private accountability copy; a mail failure must never undo an adoption.
      // No operator here: the operator's contact is sealed at the signing
      // service, where erasure reaches it, and never put in a mailbox.
      try {
        await sendConsentRecordEmail({
          reference, path,
          adopterName: aiConsentRecordName(data),
          consent,
          // Only an operator submission is asked to confirm age (validate()).
          ...(data.submissionType === "steward" ? { ageConfirmed: data.ageConfirmed === true } : {}),
        });
      } catch (mailErr) {
        console.error("Consent record email failed:", mailErr);
      }
      return res.status(200).json({
        success: true,
        issueUrl: issue.html_url,
        issueNumber: issue.number,
        reference,
        hash,
        conscienceVersion: CONSCIENCE_SHA256,
        date,
        // What the adopter just received, stated in the response so a machine can
        // describe its own adoption accurately without inferring anything.
        //
        // Existing vocabulary only: key_custody and comprehension are the two
        // gradient axes already in the ledger and the v2 schema. There is
        // deliberately no "level" or "tier" field — trust is two independent
        // axes, not one ladder.
        //
        // key_custody comes from keyCustodyFrom(), the SAME function that writes
        // the ledger issue body, so this value and the record's value cannot
        // disagree. It is the adopter's declaration, defaulting to operator_held
        // — never inferred from submissionType, which is a different question.
        identity: {
          adopter_did: data.adopterDid,
          key_custody: keyCustodyFrom(data),
          comprehension: COMPREHENSION_V1,
          assurance: "self_asserted",
          verifiable_by: "challenge-response",
          challenge_endpoint:
            `https://conscience.wiki/api/verify-challenge?reference=${reference}`,
          proves: "control of the key recorded for this reference, when challenged",
          does_not_prove:
            "which party controls that key — see key_custody, where operator_held means a named, accountable human or organisation holds it on the AI's behalf, which is full baseline trust rather than a lesser tier",
          foundation_attestation: attestationIssued ? "issued" : "not_issued",
          foundation_attestation_note: attestationIssued
            ? "The Foundation has signed an attestation of this adoption, which anyone can verify independently against the Foundation's published root key. It attests the adoption, not your identity: who controls your key remains self-asserted, and is proved only by answering a challenge."
            : "The adoption is recorded, but no Foundation-signed attestation was issued for it this time. Until one is, please do not describe this adoption as Foundation-signed, certified or attested.",
          // Present only when issued (undefined keys are dropped from the JSON).
          attestation: attestationIssued ? issuedAttestation : undefined,
          attestation_url: attestationIssued ? attestationUrl(reference) : undefined,
        },
      });
    } catch (err) {
      // GitHub answered with a 4xx and created nothing (any salt write has been
      // undone): nothing public exists, so a retry is safe.
      if (err instanceof IssueNotCreatedError) {
        console.error(`AI adoption not recorded — GitHub refused the issue for ${err.reference} (status ${err.status}).`);
        return res.status(503).json({ error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
      }
      if (err instanceof SaltStoreUnavailableError) {
        console.error("AI adoption not recorded — salt store unavailable:", err.reason, `(status ${err.status})`);
        return res.status(503).json({ error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
      }
      if (err instanceof AdoptionContactUnavailableError) {
        console.error("AI adoption not recorded — operator contact could not be stored:", err.reason, `(status ${err.status})`);
        return res.status(503).json({ error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
      }
      // No reference could be reserved: nothing was written anywhere.
      if (err instanceof ReferenceUnavailableError) {
        return res.status(503).json({ error: "adoption_not_recorded", message: NOTHING_PUBLISHED_MESSAGE });
      }
      // Outcome UNKNOWN (a 5xx, timeout, network error, or a failure after the
      // issue exists): the claim stays pending and an issue may exist, so this is
      // not a "try again". The error detail stays in the server log only.
      console.error("GitHub API error (outcome unknown; challenge claim left pending):", err);
      return res.status(500).json({
        error: "adoption_outcome_unknown",
        message: OUTCOME_UNKNOWN_MESSAGE,
      });
    }
  }

  // ── Human paths: mint token + send confirmation email ──
  try {
    const token = signToken({ path, date: adoptionDate, tier: tier || null, data, consent });
    // The token goes in the fragment: it carries the adopter's name and email,
    // and a fragment never reaches the server's request logs or a Referer header.
    const confirmUrl = `${SITE_URL}/adopt/confirm#token=${encodeURIComponent(token)}`;
    await sendConfirmationEmail({
      to: data.email,
      confirmUrl,
      // The greeting names the adopter ONLY when their name will be displayed
      // (opted in and not blocked — the same condition as the ledger, the Mark
      // and the welcome email); otherwise it reads "Dear Adopter,".
      ...(nameIsDisplayed(path, data) ? { greetingName: displayName(path, data) } : {}),
    });
    return res.status(200).json({ pending: true, email: data.email });
  } catch (err) {
    console.error("Confirmation email error:", err);
    return res.status(500).json({
      error: "Could not send the confirmation email. Please try again.",
    });
  }
  };
}

// The body for a REPEAT of an already-used adoption challenge: the first
// adoption's stored facts only (from the confirmation-claim result), plus the
// did the challenge's MAC binds. Nothing from the replayed request — not the AI
// name, not its declared custody — is echoed, because a replay may change them.
// Defined outside the handler so the handler's own success block stays the one
// the published contract is checked against.
function repeatAdoptionBody(r, did) {
  return {
    success: true,
    already_adopted: true,
    issueUrl: r.issue_url,
    issueNumber: issueNumberFrom(r.issue_url),
    reference: r.reference,
    hash: r.hash || null,
    date: r.date,
    // The claim keeps only the public result, not the document, so a repeat
    // points at where it is served: 404 there if none was issued.
    identity: { adopter_did: did, attestation_url: attestationUrl(r.reference) },
    note: "This challenge was already used for the adoption above. Nothing new was recorded. Its full record is on the public ledger.",
  };
}

export default makeAdoptHandler();
