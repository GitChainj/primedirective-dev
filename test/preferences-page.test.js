// src/lib/preferencesPage.js — the /preferences logic and wording (3d-c-b2).
// Plan: ~/Stewards-Desk/plans/preferences-unsubscribe-plan.md (decisions 1-7).

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import {
  PREFS_TEXT, PREFS_ERRORS, readLinkFromHash, stripLinkFromUrl, keylessMessage,
  readErrorMessage, saveErrorMessage, stateFromRead, termLine, formatExpiry,
  EMAIL_PATTERN, isPlausibleEmail, canTurnOn, changedFields, needsEmail, saveBlocker,
  saveBody, stateAfterSave, addressHint,
} from "../src/lib/preferencesPage.js";
import { DISCLOSURE } from "../src/consent/disclosure.js";

const REPO = path.resolve(import.meta.dirname, "..");
const REF = "UPD-2026-0042";
const KEY = "k".repeat(43);
const LIVE = { live: true, reason: null };
const LAPSED = { live: false, reason: "this adoption has lapsed — its 12-month term has expired and it must be recommitted" };
const base = (o = {}) => ({ reference: REF, display: false, remind: false, updates: false, hasEmail: false, expires: "2027-12-05", lifecycle: LIVE, ...o });

// ── The link ──

test("the link is read from the fragment only, and both ref and key are needed", () => {
  assert.deepStrictEqual(readLinkFromHash(`#ref=${REF}&key=${KEY}`), { ref: REF, key: KEY });
  assert.deepStrictEqual(readLinkFromHash(`#key=${KEY}&ref=${REF}`), { ref: REF, key: KEY });
  assert.strictEqual(readLinkFromHash(`?ref=${REF}&key=${KEY}`), null, "a query string is not read");
  assert.strictEqual(readLinkFromHash(`ref=${REF}&key=${KEY}`), null);
  assert.strictEqual(readLinkFromHash(`#ref=${REF}`), null);
  assert.strictEqual(readLinkFromHash(`#key=${KEY}`), null);
  assert.strictEqual(readLinkFromHash(""), null);
  assert.strictEqual(readLinkFromHash(undefined), null);
});

test("the strip helper clears the fragment and any query, keeping the path; nothing to clear, no call", () => {
  const calls = [];
  const win = (hash, search = "") => ({
    location: { pathname: "/preferences", hash, search },
    history: { replaceState: (...a) => calls.push(a) },
  });
  stripLinkFromUrl(win(`#ref=${REF}&key=${KEY}`));
  assert.deepStrictEqual(calls, [[null, "", "/preferences"]]);
  stripLinkFromUrl(win("", "?x=1"));
  assert.strictEqual(calls.length, 2);
  stripLinkFromUrl(win(""));
  assert.strictEqual(calls.length, 2, "no replaceState when the address is already clean");
});

test("a keyless visit: the reload message only on a reload, otherwise the missing-link message", () => {
  assert.strictEqual(keylessMessage("reload"), PREFS_ERRORS.reloaded);
  for (const t of ["navigate", "back_forward", "prerender", undefined]) {
    assert.strictEqual(keylessMessage(t), PREFS_ERRORS.missingLink, String(t));
  }
});

// ── Status → message ──

test("each read status maps to its approved message", () => {
  assert.strictEqual(readErrorMessage(400), "This link is incomplete. Please open the link from your welcome email again.");
  assert.strictEqual(readErrorMessage(401), PREFS_ERRORS.incomplete);
  assert.strictEqual(readErrorMessage(403), "This link doesn't match this adoption. Please use the link from your welcome email.");
  assert.strictEqual(readErrorMessage(404), "We hold no preferences for this adoption. It may have ended, and its record may have been erased.");
  assert.strictEqual(readErrorMessage(429), "Too many attempts. Please wait a minute and try again.");
  for (const s of [502, 503, 504, 500, 0]) {
    assert.strictEqual(readErrorMessage(s), "Your preferences can't be shown right now. Nothing has changed. Please try again later.", String(s));
  }
});

test("each save status maps to its approved message (decision 7 for 401/403/404/429)", () => {
  assert.strictEqual(saveErrorMessage(400), "That change couldn't be saved. To receive reminders or updates, please enter an email address.");
  for (const s of [401, 502, 503, 504, 500, 0]) {
    assert.strictEqual(saveErrorMessage(s), "Your change couldn't be saved, so nothing has changed. Please try again later.", String(s));
  }
  assert.strictEqual(saveErrorMessage(403), PREFS_ERRORS.forbidden);
  assert.strictEqual(saveErrorMessage(404), PREFS_ERRORS.notFound);
  assert.strictEqual(saveErrorMessage(429), PREFS_ERRORS.tooMany);
});

// ── The read fails closed ──

test("a failed or partial read gives no switch state, never all off", () => {
  for (const body of [null, undefined, {}, { error: "x" }, base({ display: undefined }), base({ hasEmail: "yes" }), base({ lifecycle: undefined })]) {
    assert.strictEqual(stateFromRead(body), null, JSON.stringify(body));
  }
  assert.deepStrictEqual(stateFromRead(base({ display: true })), base({ display: true }));
});

// ── The term line ──

test("the term line: in force with a long date, lapsed notice when not live, nothing without a date", () => {
  assert.strictEqual(termLine(base()), "In force until 5 December 2027.");
  assert.strictEqual(termLine(base({ lifecycle: LAPSED })), "This adoption's 12-month term has ended. You can still turn options off.");
  assert.strictEqual(termLine(base({ expires: null })), null);
  assert.strictEqual(formatExpiry("2027-01-01"), "1 January 2027", "no time-zone shift");
});

test("an expiry that cannot be parsed reads as lapsed (the shared liveness says not live)", async () => {
  const { liveness } = await import("../api/_lib/liveness.js");
  const lifecycle = liveness({ expires: "not-a-date" });
  assert.strictEqual(lifecycle.live, false);
  assert.strictEqual(termLine(base({ expires: "not-a-date", lifecycle })), PREFS_TEXT.termLapsed);
  assert.strictEqual(canTurnOn(lifecycle), false);
});

// ── Editing rules ──

test("a save sends only the changed fields plus prefs_key", () => {
  const before = base({ display: true, remind: true, hasEmail: true });
  const after = { ...before, display: false };
  const changes = changedFields(before, after);
  assert.deepStrictEqual(changes, { display: false });
  assert.deepStrictEqual(saveBody(REF, KEY, changes), { ref: REF, prefs_key: KEY, display: false });
  assert.deepStrictEqual(changedFields(before, { ...before }), {}, "nothing changed");
  assert.deepStrictEqual(changedFields(before, { ...before, email: "  new@example.org " }), { email: "new@example.org" });
  assert.deepStrictEqual(changedFields(before, { ...before, email: "   " }), {}, "a blank field is not a change");
  assert.strictEqual(saveBlocker(before, { ...before }), "unchanged", "Save stays disabled until something changes");
});

test("turning on reminders or updates with no address requires one", () => {
  const before = base();
  assert.strictEqual(needsEmail(before, { ...before, remind: true }), true);
  assert.strictEqual(needsEmail(before, { ...before, updates: true }), true);
  assert.strictEqual(saveBlocker(before, { ...before, remind: true }), "email-needed");
  assert.strictEqual(saveBlocker(before, { ...before, remind: true, email: "a@b.co" }), null);
  assert.strictEqual(needsEmail(base({ hasEmail: true }), { ...base({ hasEmail: true }), updates: true }), false, "an address on file is enough");
  assert.strictEqual(needsEmail(before, { ...before, display: true }), false, "display needs no address");
});

test("the address is checked with the service's exact pattern before saving (decision 6)", () => {
  assert.strictEqual(EMAIL_PATTERN.source, "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$", "the same pattern as server.js handleSetPrefs");
  for (const ok of ["a@b.co", "first.last+tag@example.org"]) assert.ok(isPlausibleEmail(ok), ok);
  for (const bad of ["", "a@b", "a b@c.d", "a@@b.c", "@b.c", `${"a".repeat(250)}@b.co`, null]) assert.ok(!isPlausibleEmail(bad), String(bad));
  const before = base({ hasEmail: true, remind: true });
  assert.strictEqual(saveBlocker(before, { ...before, email: "not-an-address" }), "email-invalid");
});

test("the address hint shows on blur only, only for a non-empty address that fails the check", () => {
  assert.strictEqual(PREFS_TEXT.addressInvalid, "That email address doesn't look right. Please check it.");
  assert.strictEqual(addressHint("not-an-address", true), PREFS_TEXT.addressInvalid);
  assert.strictEqual(addressHint("a@b", true), PREFS_TEXT.addressInvalid);
  assert.strictEqual(addressHint("not-an-address", false), null, "not while typing");
  assert.strictEqual(addressHint("", true), null, "empty: no hint");
  assert.strictEqual(addressHint("   ", true), null, "blank: no hint");
  assert.strictEqual(addressHint("a@b.co", true), null, "a plausible address: no hint");
  assert.strictEqual(addressHint(" a@b.co ", true), null, "trimmed as the save trims it");
});

test("when lapsed, nothing can be turned on and no address given; turning off is still allowed (decision 3)", () => {
  assert.strictEqual(canTurnOn(LIVE), true);
  assert.strictEqual(canTurnOn(LAPSED), false);
  assert.strictEqual(canTurnOn(undefined), false);
  const off = base({ lifecycle: LAPSED });
  for (const k of ["display", "remind", "updates"]) {
    assert.strictEqual(saveBlocker(off, { ...off, [k]: true, email: "a@b.co" }), "lapsed", k);
  }
  assert.strictEqual(saveBlocker(off, { ...off, email: "a@b.co" }), "lapsed", "no new address on a lapsed adoption");
  const on = base({ lifecycle: LAPSED, display: true, remind: true, updates: true, hasEmail: true });
  assert.strictEqual(saveBlocker(on, { ...on, display: false }), null);
  assert.strictEqual(saveBlocker(on, { ...on, remind: false, updates: false }), null);
});

test("after a save, hasEmail follows the service's rule (the PATCH reply does not carry it)", () => {
  const before = base({ remind: true, hasEmail: true });
  assert.strictEqual(stateAfterSave(before, { remind: false }, { display: false, remind: false, updates: false }).hasEmail, false, "both off: erased");
  assert.strictEqual(stateAfterSave(base(), { updates: true, email: "a@b.co" }, { display: false, remind: false, updates: true }).hasEmail, true);
  assert.strictEqual(stateAfterSave(before, { display: true }, { display: true, remind: true, updates: false }).hasEmail, true, "unchanged");
  const s = stateAfterSave(before, { display: true }, { display: true, remind: true, updates: false, email: "x@y.z" });
  assert.ok(!("email" in s), "an address is never kept in page state");
});

// ── Wording ──

test("the opt-in labels equal DISCLOSURE.optIns in disclosure.js", () => {
  assert.strictEqual(PREFS_TEXT.reminderLabel, DISCLOSURE.optIns.reminder.label);
  assert.strictEqual(PREFS_TEXT.updatesLabel, DISCLOSURE.optIns.updates.label);
  assert.strictEqual(PREFS_TEXT.displayLabel, DISCLOSURE.optIns.display.label);
  assert.strictEqual(PREFS_TEXT.reminderLabel, "Email me a reminder before my adoption lapses.");
  assert.strictEqual(PREFS_TEXT.updatesLabel, "Email me stewardship updates from the Foundation.");
  assert.strictEqual(PREFS_TEXT.displayLabel, "Show my name publicly beside my adoption and on my Conscience Mark.");
  assert.strictEqual(PREFS_TEXT.displayConsent, DISCLOSURE.optIns.display.consent);
});

test("the display switch carries the label and the 'I understand' sentence inside the same label — not a link or tooltip", () => {
  const src = fs.readFileSync(path.join(REPO, "src", "Preferences.jsx"), "utf8");
  const sw = src.slice(src.indexOf('checked={draft.display}'), src.indexOf("</label>", src.indexOf('checked={draft.display}')));
  assert.match(sw, /\{PREFS_TEXT\.displayLabel\}\s*<span className="pf-switch-consent">\{PREFS_TEXT\.displayConsent\}<\/span>/);
  assert.ok(!/title=|<a |onMouseEnter|<details/.test(sw), "not a link, tooltip or collapsed panel");
  assert.match(src, /\.pf-switch-consent \{ display:block;[^}]*font-size:\.85rem;/, "beneath the label, in smaller text");
});

test("the page wording is the approved text", () => {
  assert.strictEqual(PREFS_TEXT.title, "Your adoption preferences");
  assert.strictEqual(PREFS_TEXT.referenceLine(REF), `Adoption ${REF}`);
  assert.strictEqual(PREFS_TEXT.intro, "Choose what you receive from us and whether your name is shown publicly beside your adoption and on your Conscience Mark. Changes take effect when you save.");
  assert.strictEqual(PREFS_TEXT.addressOnFile, "An email address is on file. For your privacy, it isn't shown here.");
  assert.strictEqual(PREFS_TEXT.noAddressOnFile, "No email address is on file.");
  assert.strictEqual(PREFS_TEXT.addressFieldHint, "We use this only for the options you turn on above.");
  assert.strictEqual(PREFS_TEXT.changeAddressLink, "Use a different address");
  assert.strictEqual(PREFS_TEXT.erasureNote, "When reminders and updates are both off, your email address is erased.");
  assert.strictEqual(PREFS_TEXT.displayNote, "The Foundation may decline to display a name.");
  assert.strictEqual(PREFS_TEXT.displayHeading, "Showing your name");
  assert.ok(!("ledgerHeading" in PREFS_TEXT), "the switch is no longer headed 'Public ledger'");
  assert.strictEqual(PREFS_TEXT.saved, "Your preferences are saved.");
  assert.strictEqual(PREFS_TEXT.footer, "This page opens from the link in your welcome email. Keep that email, and please don't forward it.");
  assert.strictEqual(PREFS_ERRORS.missingLink, "This page needs the link from your welcome email. Please open that link again.");
  assert.strictEqual(PREFS_ERRORS.reloaded, "For your security, the link's key is cleared when the page opens. Please open the link from your welcome email again.");
});
