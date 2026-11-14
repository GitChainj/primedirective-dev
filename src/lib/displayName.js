// src/lib/displayName.js
//
// Sanitise an adopter-supplied display name for safe public rendering. The name
// is shown AS GIVEN and is not verified by the Foundation, so the job here is
// only to make an arbitrary string safe and bounded to look at:
//   - turn whitespace (tab, newline, ...) into a single space FIRST, so
//     "John\nSmith" becomes "John Smith", not "JohnSmith";
//   - strip control, zero-width, and bidirectional-override characters that
//     could hide text or visually reorder it (including the BOM / ZWNBSP, which
//     is whitespace to \s but must be removed, not turned into a space);
//   - cap the length by whole characters (code points, so a cut never splits an
//     emoji / surrogate pair), with an ellipsis.
// Plain text only -- the caller renders the result as a text node, never HTML.
//
// Pure and browser-safe: no imports, no DOM.

export const DISPLAY_NAME_MAX = 80;

const ELLIPSIS = String.fromCodePoint(0x2026);

// Whitespace to KEEP as a visible gap (turned into one space). This is the \s
// set MINUS the BOM / ZWNBSP (FEFF), which we strip instead. Numeric ranges, so
// this source stays pure ASCII and reviewable.
const WHITESPACE_RANGES = [
  [0x0009, 0x000D], [0x0020, 0x0020], [0x00A0, 0x00A0], [0x1680, 0x1680],
  [0x2000, 0x200A], [0x2028, 0x2029], [0x202F, 0x202F], [0x205F, 0x205F],
  [0x3000, 0x3000],
];

// Code points to REMOVE: C0 controls, DEL + C1, Arabic letter mark, zero-width
// + LRM/RLM, bidi embeddings/overrides, word-joiner + invisibles, bidi isolates,
// and the BOM / ZWNBSP. (C0 whitespace also falls in 0000-001F, but whitespace
// is classified first below, so tab/newline become a space rather than vanish.)
const STRIP_RANGES = [
  [0x0000, 0x001F], [0x007F, 0x009F], [0x061C, 0x061C],
  [0x200B, 0x200F], [0x202A, 0x202E], [0x2060, 0x2064],
  [0x2066, 0x2069], [0xFEFF, 0xFEFF],
];

const inRanges = (cp, ranges) => ranges.some(([a, b]) => cp >= a && cp <= b);

export function sanitizeDisplayName(raw) {
  if (typeof raw !== "string") return "";
  const out = [];
  for (const ch of raw) { // iterates by code point
    const cp = ch.codePointAt(0);
    if (inRanges(cp, WHITESPACE_RANGES)) out.push(" ");   // keep as a single space
    else if (inRanges(cp, STRIP_RANGES)) continue;        // remove entirely
    else out.push(ch);
  }
  const collapsed = out.join("").replace(/ +/g, " ").trim();
  const chars = Array.from(collapsed); // code points, not UTF-16 units
  if (chars.length <= DISPLAY_NAME_MAX) return collapsed;
  return chars.slice(0, DISPLAY_NAME_MAX - 1).join("").replace(/ +$/, "") + ELLIPSIS;
}
