// api/adopt-confirm.js — step 2 of the human adoption flow (D4).
//
// Verifies the HMAC confirmation token, creates the public ledger issue (using
// the date/name pinned in the token, so the hash matches what it would have
// been at submit time), and — for a registered organisation — sends the private
// steward verification email with the business number and a direct registry
// link (D3 + Additions 2/3). Returns the display facts so the confirmation page
// can render the Seal/Mark and trigger the welcome email, on any device.

import { Octokit } from "@octokit/rest";
import {
  createAdoptionIssue, displayName, isRegisteredOrgType,
} from "./_lib/adoptionCore.js";
import { verifyToken } from "./_lib/adoptToken.js";
import { confirmResponseBody } from "./_lib/confirmResponse.js";
import { registryLink } from "./_lib/registries.js";
import { sendStewardEmail, sendConsentRecordEmail, sendAttestationRecordEmail } from "./_lib/email.js";
import { attestationEnabled, issueAttestation, identityClassForPath } from "./_lib/attestation.js";
import { SaltStoreUnavailableError } from "./_lib/saltStoreClient.js";

export default async function handler(req, res) {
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

  const { path, date, tier, data, consent } = verified.payload;

  try {
    const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
    const { issue, reference, hash, date: adoptionDate, adopterName, adopterCommitment, saltHex, displayBlocked, nameDisplayed, prefsKey } =
      await createAdoptionIssue(octokit, { path, data, adoptionDate: date, disclosureVersion: consent && consent.disclosureVersion });

    // Private steward email for registered organisations (business number stays
    // out of the public issue). Best-effort — never blocks the confirmation.
    if (path === "organisation" && isRegisteredOrgType(data.orgType)) {
      try {
        const registry = registryLink(data.country, data.usState);
        await sendStewardEmail({
          adopterName, representativeName: data.representativeName,
          orgType: data.orgType, businessNumber: data.businessNumber,
          registry, country: data.country, reference, issueUrl: issue.html_url, email: data.email,
        });
      } catch (mailErr) {
        console.error("Steward email failed (adoption still recorded):", mailErr && mailErr.message);
      }
    }

    // Signed attestation (Piece 3 Phase B) — INERT unless all three of
    // UPD_ATTESTATION_ENABLED / UPD_SIGNING_SERVICE_URL / UPD_SIGNING_SERVICE_TOKEN
    // are set, which they are not in production. The adoption and its ledger
    // record are already final above; this is strictly additional and may never
    // undo them, so every failure is swallowed into a log line. Held privately
    // until B3 publishes the URLs the attestation names.
    if (attestationEnabled()) {
      try {
        const result = await issueAttestation({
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
        await sendConsentRecordEmail({ reference, path, consent });
      } catch (mailErr) {
        console.error("Consent record email failed (adoption still recorded):", mailErr && mailErr.message);
      }
    }

    // The body is built by a pure function so its fields (path, salt, commitment,
    // name_displayed …) are pinned by test/salt-panel.test.js.
    return res.status(200).json(confirmResponseBody({
      issue, reference, hash, adoptionDate, adopterCommitment, saltHex, prefsKey,
      path, tier, displayBlocked, nameDisplayed, adopterName, data,
    }));
  } catch (err) {
    if (err instanceof SaltStoreUnavailableError) {
      // Fail closed: the salt could not be stored, so NOTHING was published and
      // no email or attestation was issued. Ask the adopter to try again.
      console.error("Adoption not recorded — salt store unavailable:", err.reason, `(status ${err.status})`);
      return res.status(503).json({
        error: "adoption_not_recorded",
        message: "Your adoption could not be recorded safely, so nothing was published. Please use your confirmation link again later.",
      });
    }
    console.error("GitHub API error:", err);
    return res.status(500).json({
      error: "Failed to record your adoption. Please try again.",
      details: err.message,
    });
  }
}
