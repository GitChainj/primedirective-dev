// src/lib/privateFieldHints.js
//
// The notice given on the fields whose values are held PRIVATELY as the
// adoption's contact — sealed at the signing service for the Steward alone, on
// legitimate interests with notice (Privacy §2.9), and never published. The
// counterpart of publicFieldHints.js, which marks the fields that ARE published.
// Approved wording (steward, 2026-11-29/30); test/adoption-contact.test.js pins
// each string and that src/Adopt.jsx uses every one.

const HELD = "Held privately and encrypted by the Foundation.";

export const PRIVATE_HINTS = Object.freeze({
  // AI form, operator email. (The operator NAME hint is unchanged and stays inline.)
  operatorEmail: `${HELD} Used only to contact the operator about this adoption. Not published.`,
  // Organisation form, the representative's own name.
  orgRepresentativeName: `${HELD} Used only to contact the organisation about this adoption. Not published.`,
  // Organisation form, contact email.
  orgEmail: `${HELD} Used only to contact the organisation about this adoption, including anonymisation requests. Not published.`,
  // Person and venture forms, the adopter's own email. Unlike the hints above it
  // is not a sealed contact: it sends the confirmation and welcome emails, and is
  // kept (in the salt record) only when a reminder or updates opt-in needs it.
  adopterEmail: "Used only for your confirmation and welcome emails, and kept only if you ask for reminders or updates. Not published.",
});
