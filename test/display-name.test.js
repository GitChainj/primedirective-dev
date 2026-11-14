// sanitizeDisplayName: whitespace collapse (before stripping), removal of
// control / zero-width / bidi characters, and a code-point length cap that never
// splits a surrogate pair. The special characters are built from code points so
// this test source stays pure ASCII and reviewable.

import test from "node:test";
import assert from "node:assert";
import { sanitizeDisplayName, DISPLAY_NAME_MAX } from "../src/lib/displayName.js";

const cc = (n) => String.fromCharCode(n);
const ELL = String.fromCodePoint(0x2026);   // horizontal ellipsis
const EMOJI = String.fromCodePoint(0x1f600); // grinning face (one code point, two UTF-16 units)

test("collapses whitespace (incl. tab/newline) to single spaces BEFORE stripping", () => {
  assert.strictEqual(sanitizeDisplayName("John" + cc(0x0a) + "Smith"), "John Smith");
  assert.strictEqual(sanitizeDisplayName("  a " + cc(0x09) + cc(0x0a) + "  b  "), "a b");
});

test("strips control characters (C0, DEL, C1)", () => {
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x00) + cc(0x07) + "B"), "AB");
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x7f) + "B" + cc(0x9f) + "C"), "ABC");
});

test("strips zero-width characters and the BOM", () => {
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x200b) + "B" + cc(0x200d) + "C" + cc(0xfeff) + "D"), "ABCD");
});

test("strips bidirectional override / isolate / mark characters", () => {
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x202e) + "B" + cc(0x202c) + "C"), "ABC"); // RLO + PDF
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x2066) + "B" + cc(0x2069) + "C"), "ABC"); // LRI + PDI
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x200f) + "B"), "AB");                     // RLM
  assert.strictEqual(sanitizeDisplayName("A" + cc(0x061c) + "B"), "AB");                     // Arabic letter mark
});

test("re-collapses whitespace left adjacent after a control is stripped", () => {
  // "A <BEL> B" -> the bell is stripped, leaving "A  B", then re-collapsed to "A B".
  assert.strictEqual(sanitizeDisplayName("A " + cc(0x07) + " B"), "A B");
});

test("caps at 80 by whole characters, never splitting a surrogate pair", () => {
  const out = sanitizeDisplayName("x".repeat(200));
  assert.strictEqual(Array.from(out).length, DISPLAY_NAME_MAX);
  assert.ok(out.endsWith(ELL));

  // An emoji sitting at the cut boundary is kept whole. A UTF-16 slice(0, 79) of
  // this string would end on a lone high surrogate; the code-point cap does not.
  const capped = sanitizeDisplayName("a".repeat(78) + EMOJI + "zzz");
  assert.ok(capped.includes(EMOJI), "the emoji is intact, not halved");
  assert.ok(Array.from(capped).length <= DISPLAY_NAME_MAX);
  assert.ok(capped.endsWith(ELL));
});

test("non-strings and empties are safe", () => {
  assert.strictEqual(sanitizeDisplayName(null), "");
  assert.strictEqual(sanitizeDisplayName(undefined), "");
  assert.strictEqual(sanitizeDisplayName("   "), "");
});
