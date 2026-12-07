// src/lib/preferencesPage.js
//
// Pure logic and the approved wording for /preferences (3d-c-b2), kept out of
// the component so it can be unit-tested without a browser. The plan is
// ~/Stewards-Desk/plans/preferences-unsubscribe-plan.md (approved 2026-12-04,
// decisions 5-7 added 2026-12-05).
//
// - The link is /preferences#ref=…&key=… (decision 5). The key is read from the
//   fragment once and cleared from the address bar before any fetch; it is held
//   in memory only, never in storage (decision 1).
// - A failed read shows no switches at all, never a row of switches all off.
// - A lapsed adoption can only turn options off (decision 3). Enforced by the
//   page only; service-side enforcement is a post-launch item that must ship
//   before the first adoption can lapse (12 months after launch).
// - An address is checked here with the service's exact pattern before saving,
//   so the only reachable "400 on save" is the missing address (decision 6).

import { DISCLOSURE } from "../consent/disclosure.js";

// ── The approved wording ──
// The switch labels are read from DISCLOSURE.optIns, never copied, so they
// always match what the adopter consented to.
export const PREFS_TEXT = Object.freeze({
  title: "Your adoption preferences",
  referenceLine: (reference) => `Adoption ${reference}`,
  termInForce: (date) => `In force until ${date}.`,
  termLapsed: "This adoption's 12-month term has ended. You can still turn options off.",
  intro: "Choose what you receive from us and whether your name is shown publicly beside your adoption and on your Conscience Mark. Changes take effect when you save.",
  emailHeading: "Email",
  reminderLabel: DISCLOSURE.optIns.reminder.label,
  updatesLabel: DISCLOSURE.optIns.updates.label,
  addressOnFile: "An email address is on file. For your privacy, it isn't shown here.",
  noAddressOnFile: "No email address is on file.",
  addressFieldLabel: "Email address",
  addressFieldHint: "We use this only for the options you turn on above.",
  addressInvalid: "That email address doesn't look right. Please check it.",
  changeAddressLink: "Use a different address",
  erasureNote: "When reminders and updates are both off, your email address is erased.",
  // Heads the name-display switch. Not "Public ledger": a shown name appears
  // beside the adoption and on the Mark, never in the ledger record.
  displayHeading: "Showing your name",
  displayLabel: DISCLOSURE.optIns.display.label,
  // The sentence beneath the label, read from the disclosure like the label.
  displayConsent: DISCLOSURE.optIns.display.consent,
  displayNote: "The Foundation may decline to display a name.",
  saveButton: "Save changes",
  saving: "Saving…",
  loading: "Loading your preferences…",
  saved: "Your preferences are saved.",
  footer: "This page opens from the link in your welcome email. Keep that email, and please don't forward it.",
});

export const PREFS_ERRORS = Object.freeze({
  missingLink: "This page needs the link from your welcome email. Please open that link again.",
  reloaded: "For your security, the link's key is cleared when the page opens. Please open the link from your welcome email again.",
  incomplete: "This link is incomplete. Please open the link from your welcome email again.",
  forbidden: "This link doesn't match this adoption. Please use the link from your welcome email.",
  notFound: "We hold no preferences for this adoption. It may have ended, and its record may have been erased.",
  tooMany: "Too many attempts. Please wait a minute and try again.",
  readUnavailable: "Your preferences can't be shown right now. Nothing has changed. Please try again later.",
  saveNeedsEmail: "That change couldn't be saved. To receive reminders or updates, please enter an email address.",
  saveFailed: "Your change couldn't be saved, so nothing has changed. Please try again later.",
});

// ── The link: ref and key from the fragment, then cleared ──

// { ref, key } from "#ref=…&key=…", or null when either is missing. Only a
// fragment is read: a query string is not (decision 5, a clean break).
export function readLinkFromHash(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#")) return null;
  const p = new URLSearchParams(hash.slice(1));
  const ref = p.get("ref") || "";
  const key = p.get("key") || "";
  return ref && key ? { ref, key } : null;
}

// Clears the fragment (and any query) from the address bar, keeping the path.
// Shared with /unsubscribe. Takes the window so it can be tested.
export function stripLinkFromUrl(win) {
  if (win.location.hash || win.location.search) {
    win.history.replaceState(null, "", win.location.pathname);
  }
}

// A visit with no key: the reload message only when the browser reports a
// reload (the key was cleared on first opening); otherwise the missing-link one.
export function keylessMessage(navigationType) {
  return navigationType === "reload" ? PREFS_ERRORS.reloaded : PREFS_ERRORS.missingLink;
}

// ── Status → message ──

export function readErrorMessage(status) {
  if (status === 400 || status === 401) return PREFS_ERRORS.incomplete;
  if (status === 403) return PREFS_ERRORS.forbidden;
  if (status === 404) return PREFS_ERRORS.notFound;
  if (status === 429) return PREFS_ERRORS.tooMany;
  return PREFS_ERRORS.readUnavailable; // 502, 503, 504 and anything unexpected
}

export function saveErrorMessage(status) {
  if (status === 400) return PREFS_ERRORS.saveNeedsEmail;
  if (status === 403) return PREFS_ERRORS.forbidden;
  if (status === 404) return PREFS_ERRORS.notFound;
  if (status === 429) return PREFS_ERRORS.tooMany;
  return PREFS_ERRORS.saveFailed; // 401 (our service token refused), 502, 503, 504, anything else
}

// ── The read: a usable state, or nothing ──

// The proxy's 200 body as page state, or null when it is not a complete reply.
// A failed or partial read never becomes a row of switches set to off.
export function stateFromRead(body) {
  if (!body || typeof body !== "object") return null;
  for (const k of ["display", "remind", "updates", "hasEmail"]) {
    if (typeof body[k] !== "boolean") return null;
  }
  if (!body.lifecycle || typeof body.lifecycle.live !== "boolean") return null;
  return {
    reference: body.reference,
    display: body.display,
    remind: body.remind,
    updates: body.updates,
    hasEmail: body.hasEmail,
    expires: body.expires ?? null,
    lifecycle: body.lifecycle,
  };
}

// ── The term line ──

export function formatExpiry(iso) {
  const t = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(t)) return String(iso);
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(t);
}

// The lapsed notice when not live (including an expiry that cannot be parsed,
// which the shared liveness reports as not live); "In force until …" when live
// with a date; nothing when there is no date.
export function termLine(state) {
  if (!state.lifecycle.live) return PREFS_TEXT.termLapsed;
  if (state.expires) return PREFS_TEXT.termInForce(formatExpiry(state.expires));
  return null;
}

// ── Editing rules ──

// The service's exact address check (server.js handleSetPrefs).
export const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export function isPlausibleEmail(v) {
  return typeof v === "string" && v.length <= 254 && EMAIL_PATTERN.test(v);
}

// The hint under the address field, once the field has been left: shown only
// when something is typed and it fails the service's check.
export function addressHint(value, blurred) {
  const typed = typeof value === "string" ? value.trim() : "";
  return blurred && typed && !isPlausibleEmail(typed) ? PREFS_TEXT.addressInvalid : null;
}

// Only a live adoption may turn anything on or give a new address (decision 3).
export function canTurnOn(lifecycle) {
  return !!lifecycle && lifecycle.live === true;
}

// The fields that differ from what was read. A new address counts only when
// one has been typed.
export function changedFields(before, after) {
  const out = {};
  for (const k of ["display", "remind", "updates"]) {
    if (after[k] !== before[k]) out[k] = after[k];
  }
  const typed = typeof after.email === "string" ? after.email.trim() : "";
  if (typed) out.email = typed;
  return out;
}

// True when reminders or updates will be on and no address is on file or typed.
export function needsEmail(before, after) {
  const typed = typeof after.email === "string" ? after.email.trim() : "";
  return (after.remind || after.updates) && !before.hasEmail && !typed;
}

// Why a save cannot go yet, or null when it can. The Save button is disabled
// while this is not null.
export function saveBlocker(before, after) {
  const changes = changedFields(before, after);
  if (Object.keys(changes).length === 0) return "unchanged";
  if (!canTurnOn(before.lifecycle)) {
    const turnsOn = ["display", "remind", "updates"].some((k) => changes[k] === true);
    if (turnsOn || "email" in changes) return "lapsed";
  }
  if ("email" in changes && !isPlausibleEmail(changes.email)) return "email-invalid";
  if (needsEmail(before, after)) return "email-needed";
  return null;
}

// The PATCH body: the reference, the key, and only the changed fields.
export function saveBody(ref, prefsKey, changes) {
  return { ref, prefs_key: prefsKey, ...changes };
}

// The state after a successful save. The proxy's PATCH reply carries the three
// flags but not hasEmail, so it is derived: a new address puts one on file;
// with reminders and updates both off, the service erases it.
export function stateAfterSave(before, changes, reply) {
  const remind = reply.remind === true;
  const updates = reply.updates === true;
  const hasEmail = !remind && !updates ? false : ("email" in changes ? true : before.hasEmail);
  return { ...before, display: reply.display === true, remind, updates, hasEmail };
}
