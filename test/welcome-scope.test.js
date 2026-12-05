// The welcome email carries the Mark (attached), so it carries the Governing
// Regulations §4.7 short form with a visible "Full scope and limits →" link to
// section 3 (mark-scope plan, surface 9). The confirmation email attaches no
// Mark, so it does not.

import test from "node:test";
import assert from "node:assert";

process.env.SITE_URL = "https://primedirective.dev";
const { welcomeEmailHtml, confirmationEmailHtml, stewardVerificationHtml, consentRecordHtml } = await import("../api/_lib/email.js");
const { SHORT_FORM, SCOPE_URL, SCOPE_LINK_TEXT } = await import("../src/lib/markScope.js");

const REF = "UPD-2026-0007";
const HREF = 'href="https://www.primedirective.dev/governing-regulations#s3"';

test("the welcome email carries the short form once, with the visible link to section 3", () => {
  for (const html of [
    welcomeEmailHtml({ reference: REF }),
    welcomeEmailHtml({ reference: REF, prefsKey: "a".repeat(64), greetingName: "A" }),
    welcomeEmailHtml({}),
  ]) {
    assert.strictEqual(html.split(SHORT_FORM).length - 1, 1, "the short form, once");
    assert.ok(html.includes(`${SHORT_FORM} <a ${HREF}`), "the link directly follows the short form");
    assert.ok(html.includes(`>${SCOPE_LINK_TEXT}</a>`), "the link text is the visible anchor text");
    assert.strictEqual(SCOPE_URL, "https://www.primedirective.dev/governing-regulations#s3");
  }
});

test("it sits right after the line saying the Mark is attached", () => {
  const html = welcomeEmailHtml({ reference: REF });
  const attached = html.indexOf("Your Conscience Mark is attached to this email");
  const scope = html.indexOf(SHORT_FORM);
  assert.ok(attached > 0 && scope > attached);
  assert.ok(html.indexOf(`Your reference is <strong>${REF}</strong>`) > scope, "before the reference line");
});

test("no email without an attached Mark carries it", () => {
  for (const html of [
    confirmationEmailHtml({ confirmUrl: "https://primedirective.dev/adopt/confirm#token=t" }),
    stewardVerificationHtml({ reference: REF, issueUrl: "https://github.com/example/repo/issues/1" }),
    consentRecordHtml({ reference: REF, path: "person", consent: { at: "2026-12-01T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" } }),
  ]) {
    assert.ok(!html.includes(SHORT_FORM));
    assert.ok(!html.includes("governing-regulations#s3"));
  }
});
