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

// ── Single-use confirmation: what the page shows ──

// A repeat opening (already_confirmed): shown in place of the salt panel. The
// salt is shown once only. Depends on /preferences (3d-c-b2) being live at
// launch, since it points the adopter to the preferences link.
export const SECOND_OPENING_TEXT =
  "This adoption was confirmed earlier. Your salt was shown once, at that first confirmation, and is not shown again. If you kept it, it still proves this record is yours; if not, your preferences link in your welcome email still lets you manage your adoption.";

// The confirmation is still being recorded by another opening and the page has
// stopped retrying. No endless retry, and no advice to submit the form again.
export const STUCK_MESSAGE =
  "Your confirmation is being recorded. If your welcome email has not arrived within an hour, write to human@primedirective.dev with the time you confirmed.";

// The adoption this link created has since been erased (the claim is void).
export const ERASED_TEXT =
  "This confirmation link has already been used, and the adoption it created has since been erased. To adopt again, start from the adoption form.";

// A fourth welcome-email send is refused by the server.
export const SEND_LIMIT_TEXT =
  "This welcome email has already been sent three times, which is the limit. Your Conscience Mark can still be downloaded on this page.";

export const CONFIRM_RETRIES = 4;
export const CONFIRM_RETRY_DELAY_MS = 3000;

// Confirm, retrying a small fixed number of times while another opening holds
// the claim (409 "in progress"), then stop. post() returns { status, json }.
// Returns one of:
//   { kind: "success", json }   (json.already_confirmed marks a repeat opening)
//   { kind: "stuck" }           (still in progress after the retries)
//   { kind: "erased" }          (410 adoption_erased)
//   { kind: "error", message }
export async function confirmWithRetry(post, {
  retries = CONFIRM_RETRIES,
  delayMs = CONFIRM_RETRY_DELAY_MS,
  sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
} = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res;
    try { res = await post(); } catch (e) {
      return { kind: "error", message: (e && e.message) || "Network error. Please try again." };
    }
    const json = res.json || {};
    if (res.status === 200 && json.success) return { kind: "success", json };
    if (res.status === 410 && json.error === "adoption_erased") return { kind: "erased" };
    // The server could not tell whether the issue was created; the claim stays
    // pending. Same message as stopping retries — never "begin again".
    if (json.error === "adoption_outcome_unknown") return { kind: "stuck" };
    if (res.status === 409 && json.error === "confirmation_in_progress") {
      if (attempt < retries) { await sleep(delayMs); continue; }
      return { kind: "stuck" };
    }
    return { kind: "error", message: json.message || json.error || `Confirmation failed (status ${res.status}).` };
  }
  return { kind: "stuck" };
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
