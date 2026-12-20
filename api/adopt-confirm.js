// api/adopt-confirm.js — step 2 of the human adoption flow (D4).
//
// Verifies the HMAC confirmation token, creates the public ledger issue (using
// the date/name pinned in the token, so the hash matches what it would have
// been at submit time), and — for a registered organisation — sends the Steward
// a notice that a verification awaits, with the registry link, the business
// number and the Platform Rule declaration (the representative stays in the
// sealed adoption contact, read with the adoption-contact CLI). Returns the
// display facts so the confirmation page
// can render the Conscience Mark and trigger the welcome email, on any device.
//
// SINGLE-USE. A token creates at most one adoption, however many times (or
// however concurrently) its link is opened. Before anything public, the token's
// claim_id (an HMAC — never the token) is claimed at the signing service:
//   201 claimed    -> this request creates the adoption, then finalises the
//                     claim with the public result;
//   200 done       -> a repeat opening: the same reference and Mark, built from
//                     the stored result and the token, with NO salt and no
//                     prefs_key; nothing is created and nothing is sent;
//   200 pending    -> another opening is mid-flight: 409, the page retries;
//   200 void       -> the adoption was erased: 410, nothing is created;
//   anything else  -> fail closed: 503, nothing is created.
// The claim is released only when nothing public was written: no reference
// could be reserved, the salt store refused, or GitHub answered a 4xx. Any
// other failure leaves it pending, so a retry can never duplicate.

import { Octokit } from "@octokit/rest";
import {
  createAdoptionIssue, displayName, isRegisteredOrgType, IssueNotCreatedError, ReferenceUnavailableError,
  stewardRegistryDetails,
} from "./_lib/adoptionCore.js";
import { verifyToken } from "./_lib/adoptToken.js";
import { confirmResponseBody } from "./_lib/confirmResponse.js";
import { sendStewardEmail, sendConsentRecordEmail, sendAttestationRecordEmail } from "./_lib/email.js";
import { attestationEnabled, issueAttestation, identityClassForPath, attestationUrl } from "./_lib/attestation.js";
import { SaltStoreUnavailableError, AdoptionContactUnavailableError } from "./_lib/saltStoreClient.js";
import { claimIdFor, serviceClaims, issueNumberFrom } from "./_lib/confirmClaim.js";
import { STUCK_MESSAGE } from "../src/lib/confirmPage.js";

export const NOT_RECORDED_MESSAGE =
  "Your adoption could not be recorded safely, so nothing was published. Please use your confirmation link again later.";
export const ERASED_MESSAGE =
  "This confirmation link has already been used, and the adoption it created has since been erased. To adopt again, start from the adoption form.";

// deps (tests only): newOctokit, claims, saltStore, contacts, references, sendSteward,
// attestationEnabled, issueAttestation. Production uses the defaults.
export function makeAdoptConfirmHandler(deps = {}) {
  const newOctokit = deps.newOctokit || (() => new Octokit({ auth: process.env.GITHUB_TOKEN }));
  const sendSteward = deps.sendSteward || sendStewardEmail;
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

  const token = (req.body && req.body.token) || "";
  let verified;
  try {
    verified = verifyToken(token);
  } catch (err) {
    console.error("Token verify error:", err);
    return res.status(500).json({ error: "Confirmation is temporarily unavailable. Please try again." });
  }
  if (!verified.ok) {
    const msg = verified.reason === "expired"
      ? "This confirmation link has expired. Please start your adoption again."
      : "This confirmation link is not valid. Please start your adoption again.";
    return res.status(400).json({ error: msg, reason: verified.reason });
  }

  const { path, date, tier, data, consent, exp } = verified.payload;

  // ── Single-use guard: claim before anything public. Fail closed. ──
  let claimId;
  try { claimId = claimIdFor(token); } catch {
    return res.status(503).json({ error: "confirmation_unavailable", message: NOT_RECORDED_MESSAGE });
  }
  const claimed = await claims.claim(claimId, exp);
  if (!claimed.ok) {
    console.error("Confirmation guard unavailable — nothing created:", claimed.reason);
    return res.status(503).json({ error: "confirmation_unavailable", message: NOT_RECORDED_MESSAGE });
  }
  if (claimed.status === 410) {
    return res.status(400).json({ error: "This confirmation link has expired. Please start your adoption again.", reason: "expired" });
  }
  if (claimed.status === 200) {
    const state = claimed.json && claimed.json.state;
    if (state === "done" && claimed.json.result) {
      // A repeat opening: same reference, same Mark. No salt, no prefs_key, no
      // issue, no salt-store record, no email of any kind.
      const r = claimed.json.result;
      return res.status(200).json({
        ...confirmResponseBody({
          issue: { html_url: r.issue_url, number: issueNumberFrom(r.issue_url) },
          reference: r.reference, hash: null, adoptionDate: r.date,
          adopterCommitment: r.adopter_commitment, saltHex: undefined, prefsKey: undefined,
          path, tier, displayBlocked: r.display_blocked, nameDisplayed: r.name_displayed,
          adopterName: displayName(path, data), data,
          // The claim keeps the public result only, not the document: point at
          // where it is served (404 there if none was issued).
          attestation: null, attestationUrl: attestationUrl(r.reference),
        }),
        already_confirmed: true,
      });
    }
    if (state === "pending") {
      return res.status(409).json({ error: "confirmation_in_progress" });
    }
    if (state === "void") {
      return res.status(410).json({ error: "adoption_erased", message: ERASED_MESSAGE });
    }
  }
  if (claimed.status !== 201) {
    console.error("Confirmation guard gave an unexpected answer — nothing created:", claimed.status);
    return res.status(503).json({ error: "confirmation_unavailable", message: NOT_RECORDED_MESSAGE });
  }

  try {
    const octokit = newOctokit();
    let created;
    try {
      created = await createAdoptionIssue(octokit, { path, data, adoptionDate: date, disclosureVersion: consent && consent.disclosureVersion }, issueOpts);
    } catch (err) {
      // Nothing public was written in four cases, and the claim is released so
      // the same link works on retry (with a fresh reference):
      //   - no reference could be reserved, before anything was written;
      //   - the salt store refused, before any public write;
      //   - the contact store refused, before any public write (the salt write
      //     has already been undone inside createAdoptionIssue);
      //   - GitHub ANSWERED and refused the issue (IssueNotCreatedError); the salt
      //     write has already been undone inside createAdoptionIssue.
      // Any other failure (timeout, network, or after the issue exists) leaves
      // the claim pending — an issue may exist, so a retry must not create.
      if (err instanceof ReferenceUnavailableError || err instanceof SaltStoreUnavailableError || err instanceof AdoptionContactUnavailableError || err instanceof IssueNotCreatedError) {
        const released = await claims.release(claimId);
        if (!released.ok || released.status !== 204) {
          console.error("Confirmation claim could not be released; the link will show as in progress until it expires.");
        }
      }
      throw err;
    }
    const { issue, reference, hash, date: adoptionDate, adopterName, adopterCommitment, saltHex, displayBlocked, nameDisplayed, prefsKey } = created;

    // Finalise the claim with the public result, before any side effect, so a
    // repeat opening finds it. A failure here never undoes the adoption; the
    // claim stays pending and repeat openings see "in progress", never a duplicate.
    const finalized = await claims.finalize(claimId, {
      reference,
      issue_url: issue.html_url,
      date: adoptionDate,
      name_displayed: nameDisplayed === true,
      display_blocked: displayBlocked === true,
      ...(adopterCommitment ? { adopter_commitment: adopterCommitment } : {}),
    });
    if (!finalized.ok || finalized.status !== 200) {
      console.error(`Confirmation claim not finalised for ${reference} (adoption recorded):`, finalized.ok ? finalized.status : finalized.reason);
    }

    // Steward notice for registered organisations: the reference, the issue link,
    // and — so verification is one click — the registry link and the business
    // number (stewardRegistryDetails: registered legal entities only, never a
    // natural person). The organisation's name is its salted, erasable name and
    // must not sit in a mailbox erasure cannot reach; the representative and
    // their email stay in the sealed contact, which the Steward reads with
    // `upd-signing-service adoption-contact <reference>`. Neither the business
    // number nor the link is ever logged.
    // Best-effort — never blocks the confirmation.
    if (path === "organisation" && isRegisteredOrgType(data.orgType)) {
      try {
        await sendSteward({ reference, issueUrl: issue.html_url, registry: stewardRegistryDetails(path, data) });
      } catch (mailErr) {
        console.error("Steward email failed (adoption still recorded):", mailErr && mailErr.message);
      }
    }

    // Signed attestation for this adoption — issued whenever all three of
    // UPD_ATTESTATION_ENABLED / UPD_SIGNING_SERVICE_URL / UPD_SIGNING_SERVICE_TOKEN
    // are set, as they are in production. The adoption and its ledger record are
    // already final above; this is strictly additional and may never undo them,
    // so every failure is swallowed into a log line and the response says
    // not_issued. The signed document, when one is issued, goes back to the
    // confirmation page in the response below and is served publicly at its
    // attestation_url, beside the certificate, revocation lists and log it names.
    let issuedAttestation = null;
    if (attestEnabled()) {
      try {
        const result = await attest({
          reference,
          adopterName,
          adopterCommitment,
          adoptionDate,
          adoptionPath: path,
          // The class the adopter was actually shown and consented to, as
          // carried in the confirmation token; the path derivation is only a
          // fallback for a token minted before consent capture existed.
          identityClass: (consent && consent.identityClass) || identityClassForPath(path),
        });
        if (result.ok) {
          issuedAttestation = result.attestation;
          await sendAttestationRecordEmail({ reference, attestation: result.attestation });
        } else {
          console.error("Attestation not issued:", result.reason, result.detail || "");
        }
      } catch (attErr) {
        console.error("Attestation step failed (adoption still recorded):", attErr && attErr.message);
      }
    }

    // Private consent record (GDPR Article 7(1) accountability). The consent was
    // given at step 1 and travelled in the confirmation token, so the timestamp
    // is the moment the adopter ticked the box — not the moment they confirmed.
    // Internal only: never written to the public ledger issue. Best-effort.
    // No adopter name: on the person and organisation paths the record is
    // reference, path, consent time, disclosure version and identity class only.
    if (consent) {
      try {
        await sendConsentRecordEmail({ reference, path, consent, ageConfirmed: data.ageConfirmed === true });
      } catch (mailErr) {
        console.error("Consent record email failed (adoption still recorded):", mailErr && mailErr.message);
      }
    }

    // The body is built by a pure function so its fields (path, salt, commitment,
    // name_displayed …) are pinned by test/salt-panel.test.js.
    return res.status(200).json(confirmResponseBody({
      issue, reference, hash, adoptionDate, adopterCommitment, saltHex, prefsKey,
      path, tier, displayBlocked, nameDisplayed, adopterName, data,
      attestation: issuedAttestation,
      attestationUrl: issuedAttestation ? attestationUrl(reference) : null,
    }));
  } catch (err) {
    if (err instanceof SaltStoreUnavailableError) {
      // Fail closed: the salt could not be stored, so NOTHING was published and
      // no email or attestation was issued. Ask the adopter to try again.
      console.error("Adoption not recorded — salt store unavailable:", err.reason, `(status ${err.status})`);
      return res.status(503).json({
        error: "adoption_not_recorded",
        message: NOT_RECORDED_MESSAGE,
      });
    }
    if (err instanceof AdoptionContactUnavailableError) {
      // The contact could not be stored: nothing was published, the salt write
      // has been undone and the claim released.
      console.error("Adoption not recorded — organisation contact could not be stored:", err.reason, `(status ${err.status})`);
      return res.status(503).json({
        error: "adoption_not_recorded",
        message: NOT_RECORDED_MESSAGE,
      });
    }
    if (err instanceof ReferenceUnavailableError) {
      // No reference could be reserved: nothing was written anywhere, and the
      // claim has been released. (Logged where it was thrown.)
      return res.status(503).json({
        error: "adoption_not_recorded",
        message: NOT_RECORDED_MESSAGE,
      });
    }
    if (err instanceof IssueNotCreatedError) {
      // GitHub answered and refused: nothing public exists; the claim has been
      // released and the salt write undone. Logged by reference only.
      console.error(`Adoption not recorded — GitHub refused the issue for ${err.reference} (status ${err.status}).`);
      return res.status(503).json({
        error: "adoption_not_recorded",
        message: NOT_RECORDED_MESSAGE,
      });
    }
    // Outcome UNKNOWN (a 5xx, timeout, network error, or a failure after the
    // issue exists): the claim stays pending and an issue may exist, so "try
    // again" would mislead. The page shows the same words it shows when it stops
    // retrying. The error detail stays in the server log only.
    console.error("GitHub API error (outcome unknown; claim left pending):", err);
    return res.status(500).json({
      error: "adoption_outcome_unknown",
      message: STUCK_MESSAGE,
    });
  }
  };
}

export default makeAdoptConfirmHandler();
