// The Conscience Mark swap, commit 5: the surfaces.
//
//   /adopt preview      live, through the same injector; its line follows the
//                       display-consent box
//   /adopt/confirm      one Mark (one Mark, two labels), the approved line at
//                       its downloads, one PNG in the welcome email
//   /adopt re-download  no shared Mark files: a note pointing to the welcome
//                       email and the existing contact address
//   /organizations      the example square Mark bearing OPERATOR, the approved caption
//   public/downloads    the five Ceremonial Seal files offered as "Conscience
//                       Mark" are gone; Official and Transparent stay (BRAND.md)

import test from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import path from "node:path";

import { MARK_DOWNLOAD_NOTE, ORG_PENDING_TEXT, ORG_UNREGISTERED_TEXT } from "../src/lib/confirmPage.js";

const REPO = path.resolve(import.meta.dirname, "..");
const read = (...p) => fs.readFileSync(path.join(REPO, ...p), "utf8");
const flat = (s) => s.replace(/\s+/g, " ");

test("/adopt preview: live through the one injector, its line following the display-consent box", () => {
  const mark = read("src", "ConscienceMark.jsx");
  assert.match(mark, /export const PREVIEW_HELPER = "This is how your name will appear on your Conscience Mark\. You can adjust it above\.";/);
  assert.match(mark, /export const PREVIEW_NO_NAME = "Your name appears on your Conscience Mark only if you choose to show it\.";/);
  assert.match(mark, /\{fields\.consented \? PREVIEW_HELPER : PREVIEW_NO_NAME\}/);
  assert.ok(!/Show my name publicly/.test(mark), "the checkbox label is not quoted");
  const adopt = read("src", "Adopt.jsx");
  const preview = adopt.slice(adopt.indexOf("function MarkPreview"), adopt.indexOf("function CheckEmailPanel"));
  assert.match(preview, /name=\{previewMarkName\(name, display\)\}\s*consented=\{display === true\}/,
    "the typed name with the box ticked; no name without");
});

test("/adopt/confirm: one Mark, the approved line at its downloads, and one PNG in the welcome email", () => {
  assert.strictEqual(MARK_DOWNLOAD_NOTE, "To display wherever you stand behind it");
  const src = read("src", "AdoptConfirm.jsx");
  assert.strictEqual(src.split("<ConscienceMark").length - 1, 1, "one Mark on the page");
  assert.match(src, /<ConscienceMark[^>]*downloadNote=\{MARK_DOWNLOAD_NOTE\}/s);
  assert.strictEqual(src.split("renderMarkPngBlob(").length - 1, 1, "one Mark attached to the welcome email");
  assert.ok(!src.includes("orgLabelFor"), "no separate organisation Mark label");
  const mark = read("src", "ConscienceMark.jsx");
  assert.match(mark, /\{downloadNote && <p className="cmark-dl-note">\{downloadNote\}<\/p>\}\s*<div className="cmark-downloads">/,
    "the line sits directly above the download buttons");
  assert.ok(!/organisation Mark/.test(ORG_PENDING_TEXT + ORG_UNREGISTERED_TEXT), "one Mark, two labels");
  assert.strictEqual(ORG_PENDING_TEXT,
    "Your Conscience Mark above bears ADOPTER and is yours to use now. It bears OPERATOR once we have confirmed your registration and you have declared the Platform Rule. This page updates automatically — you may keep it open, or return via your welcome email.");
  // The same rule, in the same words, as the /organizations caption.
  assert.ok(read("src", "Organizations.jsx").includes("bears OPERATOR once we have confirmed your registration and you have declared the Platform Rule"));
});

test("/adopt re-download: no shared Mark files; the note points to the welcome email and the existing contact address", () => {
  const adopt = read("src", "Adopt.jsx");
  assert.ok(!adopt.includes("SEAL_DOWNLOADS") && !adopt.includes("/downloads/UPD_Seal_"));
  const block = flat(adopt.slice(adopt.indexOf("function AlreadyAdoptedBlock"), adopt.indexOf("/* ===== Main component ===== */")));
  assert.ok(block.includes("Your Conscience is always available. No need to repeat the ceremony."));
  // AI adopters receive no welcome email, hence "If you confirmed your adoption by email".
  assert.ok(block.includes(`If you confirmed your adoption by email, your Conscience Mark was attached to your welcome email. If you can't find it, write to{" "} <a href="mailto:human@primedirective.dev">human@primedirective.dev</a>.`));
  // The existing route: the address /adopt already gives for help.
  assert.ok(adopt.indexOf("write to human@primedirective.dev and we will complete your adoption personally") > 0);
});

test("/organizations: the example square Mark bearing OPERATOR, with the approved caption and alt text", () => {
  const src = read("src", "Organizations.jsx");
  assert.ok(!src.includes("UPD_Seal_"), "no Seal image");
  assert.ok(!/cryptographic verification hash/.test(src), "the old caption is gone");
  assert.match(src, /<ConscienceMark\s+mode="display"\s+label="OPERATOR"\s+name="Your organisation"\s+consented=\{true\}\s+date=\{EXAMPLE_DATE\}\s+reference="UPD-2026-0000"\s+alt="The UPD Certified AI Conscience Mark"\s*\/>/);
  const caption = /export const ORG_MARK_CAPTION =\s*([\s\S]*?);\n/.exec(src)[1].split("\n").map((l) => l.trim().replace(/^"|"\s*\+?$/g, "")).join("");
  assert.strictEqual(caption,
    "The Mark your organisation receives carries its adoption date and verification reference, which anyone can check at conscience.wiki/verify, and its name if you choose to show it. It bears OPERATOR once we have confirmed your registration and you have declared the Platform Rule.");
});

test("public/downloads: the five Ceremonial Seal files are gone; Official and Transparent stay", () => {
  const dir = path.join(REPO, "public", "downloads");
  for (const f of ["Website.svg", "Social.svg", "Document.svg", "Print.png", "Master.svg"]) {
    assert.ok(!fs.existsSync(path.join(dir, `UPD_Seal_${f}`)), f);
  }
  for (const f of ["Official.png", "Transparent.png"]) assert.ok(fs.existsSync(path.join(dir, `UPD_Seal_${f}`)), f);
});
