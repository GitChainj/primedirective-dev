// src/lib/unsubscribePage.js
//
// Pure logic and the approved wording for /unsubscribe (3d-c-c), kept out of
// the component so it can be unit-tested without a browser. The plan is
// ~/Stewards-Desk/plans/preferences-unsubscribe-plan.md.
//
// - The link is /unsubscribe#ref=…&key=… (decision 5). The key is read from the
//   fragment once and cleared from the address bar straight away, with the same
//   helpers as /preferences. It is held in memory only.
// - Opening the page changes nothing; unsubscribing needs a click, because mail
//   scanners open links on their own (decision 2).

import { readLinkFromHash, stripLinkFromUrl } from "./preferencesPage.js";

export { readLinkFromHash, stripLinkFromUrl };

export const UNSUB_TEXT = Object.freeze({
  title: "Unsubscribe",
  intro: (reference) =>
    `This stops reminders and stewardship updates for adoption ${reference}, and erases the email address we hold for it. Your adoption and its public record do not change.`,
  button: "Unsubscribe",
  working: "Unsubscribing…",
  successHeading: "You're unsubscribed",
  successBody: (reference) =>
    `We won't email you about adoption ${reference} again, and your address has been erased. To turn emails back on, use the preferences link in your welcome email.`,
});

export const UNSUB_ERRORS = Object.freeze({
  missing: "This unsubscribe link is incomplete. Please use the link from the email you received.",
  forbidden: "This unsubscribe link isn't valid. Please use the link from the email you received.",
  notFound: (reference) =>
    `We hold no email preferences for adoption ${reference}, so you won't receive reminders or updates about it.`,
  tooMany: "Too many attempts. Please wait a minute and try again.",
  unavailable: "We couldn't unsubscribe you just now. Please try again later. You can also write to privacy@primedirective.dev and ask us to remove you.",
});

// The outcome of the proxy's reply: { kind: "done" } on 200, otherwise
// { kind: "error", text }. A 400 is our own check of the link (decision 7).
export function unsubscribeOutcome(status, reference) {
  if (status === 200) return { kind: "done" };
  if (status === 400) return { kind: "error", text: UNSUB_ERRORS.missing };
  if (status === 403) return { kind: "error", text: UNSUB_ERRORS.forbidden };
  if (status === 404) return { kind: "error", text: UNSUB_ERRORS.notFound(reference) };
  if (status === 429) return { kind: "error", text: UNSUB_ERRORS.tooMany };
  return { kind: "error", text: UNSUB_ERRORS.unavailable }; // 502, 503, 504, anything else
}

// The one request, made only when the button is clicked. The key goes in the
// body, never a URL. fetchFn is injected so it can be tested.
export async function unsubscribe(link, fetchFn = fetch) {
  try {
    const res = await fetchFn("/api/adopter-unsubscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ref: link.ref, unsub_key: link.key }),
    });
    return unsubscribeOutcome(res.status, link.ref);
  } catch {
    return { kind: "error", text: UNSUB_ERRORS.unavailable };
  }
}
