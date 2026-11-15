// Offensive display-name gate. Runs server-side at display-ON only (never in the
// browser, never as-you-type): a name that matches is not shown, and the record
// keeps its commitment only. It is a backstop, not a guarantee — a static list
// cannot catch every spelling, every language, or every novel coinage. The real
// safety nets are the privacy@ appeal and the Steward display-off/on CLI.
//
// ── Vendored blocklist ──
// src/data/display-name-blocklist.txt is a VERBATIM copy of the "List of Dirty,
// Naughty, Obscene, and Otherwise Bad Words" by Shutterstock, file `en`:
//   repo:   github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words
//   commit: 4638b970cb8d9d82789564fcba1f4a1eb508ff1a   (branch master)
//   sha256: af851ecef1d5f212caba17339b12ac39cc2fef7d78c74876f67237644fcee8bd
// Used under CC BY 4.0 — https://creativecommons.org/licenses/by/4.0/ . The
// sha256 is pinned by test/display-name-filter.test.js; re-verify by re-downloading
// the file above. Do not edit the vendored copy.
//
// ── Our allow-list ──
// src/data/display-name-allowlist.txt is OURS: tokens the blocklist would catch
// that are predominantly ordinary names or places (see that file for per-entry
// reasons). It never re-admits a protected-class slur.

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sanitizeDisplayName } from "./displayName.js";

// Confusables NFKD does not fold: Cyrillic/Greek Latin look-alikes, plus a small
// leet set. NFKD already handles accents (stripped below), full-width, small-caps
// and other compatibility forms, so this table only adds what it misses. Each maps
// to the plain ASCII letter it imitates, so a swapped glyph cannot walk past.
const CONFUSABLES = {
  // leet / symbol
  "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s", "!": "i",
  // Cyrillic
  "а": "a", "е": "e", "о": "o", "р": "p", "с": "c", "х": "x",
  "у": "y", "і": "i", "ј": "j", "ѕ": "s", "к": "k", "м": "m",
  "н": "h", "т": "t", "в": "b", "г": "r", "ԁ": "d", "ԛ": "q",
  "ԝ": "w", "ѐ": "e", "ґ": "r",
  // Greek
  "ο": "o", "α": "a", "ρ": "p", "ε": "e", "ι": "i", "τ": "t",
  "κ": "k", "υ": "u", "ν": "v", "χ": "x",
};

// A display name reduced to a sequence of lowercase ASCII-letter tokens, after:
// sanitise (control/bidi/zero-width removed) -> NFKD -> strip combining marks
// (de-accent) -> lowercase -> fold confusables/leet. Separators and any remaining
// non-letters are token boundaries.
export function normalizeToTokens(raw) {
  const sanitised = sanitizeDisplayName(raw);
  const deAccented = sanitised.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
  let folded = "";
  for (const ch of deAccented) folded += CONFUSABLES[ch] ?? ch;
  return folded.match(/[a-z]+/g) ?? [];
}

function buildLists() {
  // Resolved at call time (not import time), so the gate loads lazily on first
  // use: merely importing this module never reads a file. Both functions that
  // RUN the gate must bundle the lists (vercel.json includeFiles: src/data/**):
  // api/adopt.js (the AI self-adoption path) and api/adopt-confirm.js (the
  // person/org display opt-in). Without that, the read fails and the fail-safe
  // below rejects every name.
  const dir = join(process.cwd(), "src", "data");
  const parse = (file) =>
    readFileSync(join(dir, file), "utf8")
      .split("\n")
      .map((l) => l.replace(/#.*$/, "").trim())
      .filter((l) => l !== "");

  const allow = new Set();
  for (const line of parse("display-name-allowlist.txt")) {
    const toks = normalizeToTokens(line);
    if (toks.length === 1) allow.add(toks[0]);
  }

  const singles = new Set();
  const phrases = [];
  for (const line of parse("display-name-blocklist.txt")) {
    const toks = normalizeToTokens(line);
    if (toks.length === 1) {
      if (!allow.has(toks[0])) singles.add(toks[0]);
    } else if (toks.length > 1) {
      phrases.push(toks);
    }
    // 0-token entries (e.g. a lone emoji) cannot match a name; dropped.
  }
  return { allow, singles, phrases };
}

// Lazy, cached, and FAIL-SAFE. The lists load on first use; if they cannot be
// read (or anything else throws), we log once and treat every name as blocked —
// display stays off, which is the safe default. An adoption must never fail
// because the word list could not be read.
let LISTS = null;
let LOAD_FAILED = false;
let warned = false;

function warnOnce(where, e) {
  if (warned) return;
  warned = true;
  console.error(`display-name gate: ${where} failed; treating all names as not-displayable (fail-safe):`, (e && e.message) || e);
}

function lists() {
  if (LISTS) return LISTS;
  if (LOAD_FAILED) return null;
  try {
    LISTS = buildLists();
    return LISTS;
  } catch (e) {
    LOAD_FAILED = true;
    warnOnce("list load", e);
    return null;
  }
}

// Test seam: drop the cache so the next call reloads (used to exercise the
// fail-safe path). Not used in production.
export function _reloadListsForTest() { LISTS = null; LOAD_FAILED = false; warned = false; }

function containsRun(haystack, needle) {
  if (needle.length > haystack.length) return false;
  for (let i = 0; i + needle.length <= haystack.length; i++) {
    let hit = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) { hit = false; break; }
    }
    if (hit) return true;
  }
  return false;
}

// True when the name should not be displayed. Whole-word only (a token must equal
// a single-word entry, or a contiguous run must equal a multi-word entry), so
// "Dickinson" and "Scunthorpe" pass. Returns ONLY a boolean — never the matched
// word or the name, so no caller can log either.
export function isBlockedName(raw) {
  try {
    const L = lists();
    if (!L) return true; // fail-safe: without the lists, nothing may be displayed
    const tokens = normalizeToTokens(raw);
    if (tokens.length === 0) return false;
    for (const t of tokens) if (L.singles.has(t)) return true;
    for (const phrase of L.phrases) if (containsRun(tokens, phrase)) return true;
    return false;
  } catch (e) {
    warnOnce("match", e);
    return true;
  }
}
