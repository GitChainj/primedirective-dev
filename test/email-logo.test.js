// The email header's logo (Gate 3 item 15): a small PNG on our own domain, shown
// at 28×28 from a 56×56 file (2× for high-density screens), decorative (alt=""),
// because "Universal Primary Directive" is set as text directly beneath it. No
// email template loads an image or a font from any other host.

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

process.env.SITE_URL = "https://primedirective.dev";
const { confirmationEmailHtml, welcomeEmailHtml, stewardVerificationHtml, consentRecordHtml } = await import("../api/_lib/email.js");

const REPO = path.resolve(import.meta.dirname, "..");
const LOGO = "public/brand/mark/compass-gold-56px.png";

const samples = () => [
  confirmationEmailHtml({ confirmUrl: "https://primedirective.dev/adopt/confirm?token=t" }),
  welcomeEmailHtml({ reference: "UPD-2026-0001", issueUrl: "https://github.com/example/repo/issues/1" }),
  stewardVerificationHtml({ reference: "UPD-2026-0001", issueUrl: "https://github.com/example/repo/issues/1" }),
  consentRecordHtml({ reference: "UPD-2026-0001", path: "person", consent: { at: "2026-12-01T00:00:00Z", disclosureVersion: "consent-disclosure-1.3" } }),
];

test("the header logo is the 56px mark on our own domain, 28×28, decorative", () => {
  for (const html of samples()) {
    const img = /<img [^>]*>/.exec(html)[0];
    assert.match(img, /src="https:\/\/primedirective\.dev\/brand\/mark\/compass-gold-56px\.png"/);
    assert.match(img, /width="28" height="28"/);
    assert.match(img, /alt=""/, "decorative: the name is set as text beneath it");
    assert.match(html, /Universal Primary Directive<\/div>/, "the wordmark text the alt defers to");
  }
});

test("the logo file exists, is a 56×56 PNG, and is small", () => {
  const buf = fs.readFileSync(path.join(REPO, LOGO));
  assert.strictEqual(buf.subarray(1, 4).toString("latin1"), "PNG");
  assert.strictEqual(buf.readUInt32BE(16), 56, "width");
  assert.strictEqual(buf.readUInt32BE(20), 56, "height");
  assert.ok(buf.length < 10 * 1024, `${buf.length} bytes`);
});

test("no email template loads an image or font from another host", () => {
  const src = fs.readFileSync(path.join(REPO, "api", "_lib", "email.js"), "utf8");
  for (const m of src.matchAll(/<img [^>]*src="([^"]+)"/g)) {
    assert.ok(m[1].startsWith("${SITE_URL}/"), `image on our own domain: ${m[1]}`);
  }
  assert.ok(!/fonts\.googleapis|fonts\.gstatic|@import|<link /.test(src), "no web font is loaded in email");
});
