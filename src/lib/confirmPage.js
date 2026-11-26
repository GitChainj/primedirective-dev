// src/lib/confirmPage.js
//
// Pure helpers for the confirmation page (src/AdoptConfirm.jsx), kept out of the
// component so they can be unit-tested without a browser.
//
// ── The salt panel ──
// The adopter is shown their salt ONCE, on the confirmation page, for a person
// or organisation adoption. It is never emailed, never logged and never stored
// by the site: it lives only in the page's memory for that view. The wording is
// the welcome email's former salt block (no new terms), with one change: the
// "nothing public links the record to your name" sentence follows the display
// choice, because it is false for an adopter whose name is displayed.
//
// The "you can prove this record is yours" sentence depends on the public
// name-and-salt check on the verify page ("let anyone check a name and salt
// against a commitment") shipping before the merge.

export const SALT_PANEL = Object.freeze({
  heading: "Your public record is a commitment, not your name.",
  commitmentLabel: "Adopter commitment",
  saltLabel: "Your salt",
  copy: "Copy salt",
  copied: "Copied",
});

// The paragraph under the salt. nameDisplayed is the server's name_displayed
// (nameIsDisplayed: opted in and not blocked).
export function saltPanelParagraph({ nameDisplayed, recipe }) {
  const r = recipe || "UPD-ADOPTER-v1";
  const linkSentence = nameDisplayed
    ? `Your name is shown on the ledger because you chose to display it. If you later hide it, nothing public links the record to your name without this salt.`
    : null;
  return [
    `Keep this salt. It is your copy.`,
    nameDisplayed
      ? `With it you can prove this record is yours (recipe ${r}).`
      : `With it you can prove this record is yours (recipe ${r}); without it, nothing public links the record to your name.`,
    ...(linkSentence ? [linkSentence] : []),
    `We hold an encrypted copy so we can honour an erasure request — deleting it is how your name is erased.`,
  ].join(" ");
}

// Shown for a person or organisation adoption whose confirmation response
// carried both a salt and a commitment. Never on the ai-system path (a
// single-individual AI's salt is not delivered — a recorded follow-up).
export function showSaltPanel(result) {
  if (!result) return false;
  if (result.path !== "person" && result.path !== "organisation") return false;
  return typeof result.salt === "string" && result.salt !== ""
    && typeof result.adopter_commitment === "string" && result.adopter_commitment !== "";
}

// The body the page POSTs to /api/send-welcome. It carries NO salt, commitment
// or recipe: the welcome email never contains them, so sending them would be
// exposure for nothing.
export function welcomeRequestBody({ token, reference, result, attachments }) {
  return {
    token,
    reference,
    issueUrl: result && result.issueUrl,
    attachments,
    prefsKey: result && result.prefs_key,
  };
}
