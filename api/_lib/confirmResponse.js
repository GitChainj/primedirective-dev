// api/_lib/confirmResponse.js
//
// The success body api/adopt-confirm returns to the confirmation page. Pure, so
// the fields the page depends on (path, salt, commitment, name_displayed …) can
// be pinned by a test: the handler constructs Octokit internally and cannot be
// exercised directly.

import { isRegisteredOrgType } from "./adoptionCore.js";
import { CONSCIENCE_SHA256 } from "../../src/lib/conscienceVersion.js";

export const SUBTYPE_LABELS = {
  founder: "Founder", solopreneur: "Solopreneur", "sole-proprietor": "Sole Proprietor",
};

export function confirmResponseBody({
  issue, reference, hash, adoptionDate, adopterCommitment, saltHex, prefsKey,
  path, tier, displayBlocked, nameDisplayed, adopterName, data,
  attestation, attestationUrl,
}) {
  return {
    success: true,
    issueUrl: issue.html_url,
    issueNumber: issue.number,
    reference,
    hash,
    conscienceVersion: CONSCIENCE_SHA256,
    date: adoptionDate,
    // The adopter's own copy of their salted-commitment facts — their channel
    // to later prove the record is theirs (recipe UPD-ADOPTER-v1). The salt is
    // returned here, shown once on the confirmation page, and never written to
    // the public record or emailed.
    adopter_commitment: adopterCommitment,
    commitment_recipe: "UPD-ADOPTER-v1",
    salt: saltHex,
    // The preferences key, minted once by the signing service. The page forwards
    // it to send-welcome so the welcome email can carry the preferences link; it
    // is never written to the public record.
    prefs_key: prefsKey || null,
    // The page's salt panel and certificates branch on this.
    path,
    tier: tier || null,
    // True only when the adopter opted to display their name AND it hit the
    // offensive-name gate: the adoption is complete, the name is simply not
    // shown. The page explains this without saying which word matched (nothing
    // here or in any log records the matched word or the rejected name).
    display_blocked: displayBlocked === true,
    // nameIsDisplayed() for this adoption (opted in AND not blocked). The page
    // puts a name on the Mark it attaches to the welcome email only when true.
    name_displayed: nameDisplayed === true,
    // Facts the confirmation page needs to render the certificate(s):
    adopterName,                       // hashed identity (person/venture/org name)
    email: data.email || null,
    representativeName: data.representativeName || null,
    subTypeLabel: data.subType ? (SUBTYPE_LABELS[data.subType] || null) : null,
    orgType: path === "organisation" ? data.orgType : null,
    // Registered orgs are eligible for the Mark once a steward verifies them.
    markEligible: path === "organisation" && isRegisteredOrgType(data.orgType),
    // Governing Regulations §5.3: whether this organisation declared the
    // Platform Rule. The page's label (markLabelFor) needs it, with org-verified.
    // Only the types that can become OPERATOR are asked; anyone else is false.
    platform_rule_declared: path === "organisation" && isRegisteredOrgType(data.orgType) && data.platformRuleDeclared === true,
    // The Foundation-signed attestation of this adoption, exactly as issued, or
    // null when none was issued (attestation switched off, or signing failed —
    // the adoption stands either way). attestation_url is where it is served
    // publicly; a repeat opening carries the URL only (404 there if none).
    attestation: attestation || null,
    attestation_url: attestationUrl || null,
  };
}
