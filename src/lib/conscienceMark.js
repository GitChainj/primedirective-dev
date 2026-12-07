// src/lib/conscienceMark.js — fills the Conscience Mark's live fields.
//
// The artwork is the designer's (src/assets/conscience-mark/, 2026-12-05): the
// square and the centre strip. Each carries four placeholder <text> elements,
// which this replaces:
//
//   "ADOPTER"            the label: ADOPTER, or OPERATOR (decided by the one
//                        shared function, never here)
//   "ADOPTER NAME"       the name — drawn ONLY when the adopter consented to
//                        display it; otherwise the line is omitted entirely
//   "ADOPTION DATE:"     the label, then the date: "ADOPTION DATE: 30 SEPTEMBER 2026"
//   "VERIFICATION REF:"  the label, then the reference: "VERIFICATION REF: UPD-2026-0001"
//
// Every line is measured with the real advance widths of the self-hosted fonts
// (src/lib/markMetrics.js, generated from public/fonts). A line that does not
// fit its box keeps the designer's size if it can, wraps (the name only, up to
// the format's line limit), and otherwise shrinks until it fits. Nothing is ever
// truncated. Measurement ignores kerning and adds a margin, so it errs wide.
//
// Pure string transform — no React, no DOM — so it is unit-tested and shared by
// the inline renderer and the PNG export.

import { MARK_METRICS } from "./markMetrics.js";
import { MARK_LABELS } from "./markLabel.js";

// The two labels are defined beside the one function that chooses between them.
export { MARK_LABELS };

// The two colourways. gold: the artwork as drawn. navy: for light backgrounds
// — every gold shape and every field turns navy #0A1628, and the 11 white
// CONSCIENCE™ shapes stay white (the designer's own navy version, 2026-11).
export const GOLD = "#D4A853";
export const NAVY = "#0A1628";
export const COLOURS = Object.freeze(["gold", "navy"]);

const PLACE = { label: "ADOPTER", name: "ADOPTER NAME", date: "ADOPTION DATE:", ref: "VERIFICATION REF:" };

// The text box each format's lines must fit. The strip's is the designer's own
// guide <rect>; the square has none, so its box is 640 wide, centred on the
// artwork (x 192–832; approved 2026-12-06, to be confirmed on the preview).
// Both allow a two-line name (decided 2026-12-06). The canvas never grows: the
// output viewBox is always the artwork's own.
//   square: a second name line pushes the date and reference down; with no
//           name they move up into its place. Everything stays inside 1024×1024.
//   strip:  the name stays inside the designer's guide box; the date and
//           reference never move, so with no name the name area is simply blank.
export const FORMATS = Object.freeze({
  square: { viewBox: "0 0 1024 1024", box: { x: 192, width: 640 }, nameLines: 2, flow: "push" },
  strip: { viewBox: "0 0 1200 360", box: null, nameLines: 2, flow: "fixed" },
});

// The artwork names its fonts by PostScript name; the page and the PNG export
// load them by family (public/fonts/fonts.css).
const FONT = {
  "Gelasio-Bold": { family: "Gelasio, Georgia, serif", metrics: "Gelasio-Bold" },
  "IBMPlexMono-Bold": { family: "'IBM Plex Mono', monospace", metrics: "IBMPlexMono-Bold" },
};

// Measured width errs wide by this much: no kerning is applied.
export const MARGIN = 1.02;
const MIN_SIZE = 6;
const NAME_LINE_HEIGHT = 1.2;

const XML_ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escapeXml = (s) => String(s).replace(/[&<>"]/g, (c) => XML_ESC[c]);

// The width, in artwork units, of a line set in one of the Mark's fonts. A
// character not in the table counts as the font's widest advance.
export function measure(text, font, size, letterSpacing = 0) {
  const m = MARK_METRICS[font];
  if (!m) throw new Error(`unknown Mark font ${font}`);
  const chars = [...String(text)];
  let units = 0;
  for (const ch of chars) {
    const a = m.advances[ch.codePointAt(0)];
    units += a == null ? m.maxAdvance : a;
  }
  const spacing = Math.max(0, chars.length - 1) * letterSpacing;
  return (units * size / m.unitsPerEm + spacing) * MARGIN;
}

// Letter spacing scales with the type, so a shrunk line keeps the designer's
// proportions (the artwork gives it in fixed units at the designer's size).
export const spacingAt = (letterSpacing, designSize, size) => Math.round(letterSpacing * (size / designSize) * 100) / 100;

// The largest size, no bigger than the designer's, at which the line fits.
export function fitSize(text, font, size, letterSpacing, maxWidth) {
  const at = (s) => measure(text, font, s, spacingAt(letterSpacing, size, s));
  if (at(size) <= maxWidth) return size;
  let s = Math.floor(size * (maxWidth / at(size)) * 10) / 10;
  while (s > MIN_SIZE && at(s) > maxWidth) s = Math.round((s - 0.1) * 10) / 10;
  return Math.max(s, MIN_SIZE);
}

// Greedy word wrap; a single word wider than the box is its own line.
function wrap(words, fits) {
  const lines = [];
  let cur = "";
  for (const w of words) {
    const trial = cur ? `${cur} ${w}` : w;
    if (!cur || fits(trial)) cur = trial;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// The name's lines and size: the designer's size on one line if it fits; else
// wrapped, up to maxLines; else shrunk until it fits in maxLines. Never cut.
// heightOk(lineCount, size) is the format's vertical limit (the strip's guide
// box, the square's bottom edge); a size must satisfy it too.
export function fitName(text, font, size, letterSpacing, maxWidth, maxLines, heightOk = () => true) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const width = (line, s) => measure(line, font, s, spacingAt(letterSpacing, size, s));
  for (let s = size; s >= MIN_SIZE; s = Math.round((s - 0.5) * 10) / 10) {
    const lines = maxLines > 1 ? wrap(words, (l) => width(l, s) <= maxWidth) : [words.join(" ")];
    if (lines.length <= maxLines && lines.every((l) => width(l, s) <= maxWidth) && heightOk(lines.length, s)) {
      return { lines, size: s };
    }
  }
  // Even at the smallest step it does not fit in maxLines: keep maxLines lines
  // (the last carrying the rest) and shrink to the widest of them.
  const lines = maxLines > 1 ? wrap(words, (l) => width(l, MIN_SIZE) <= maxWidth) : [words.join(" ")];
  const merged = lines.length > maxLines ? [...lines.slice(0, maxLines - 1), lines.slice(maxLines - 1).join(" ")] : lines;
  let s = Math.min(...merged.map((l) => fitSize(l, font, size, letterSpacing, maxWidth)));
  while (s > MIN_SIZE && !heightOk(merged.length, s)) s = Math.round((s - 0.1) * 10) / 10;
  return { lines: merged, size: s };
}

// How far a capital line's ink can fall below its baseline (Q, J, a comma).
const DESCENT = 0.25;

// One placeholder <text>: its position and type.
function readField(svg, placeholder) {
  const m = svg.match(new RegExp(`<text\\b([^>]*)>${placeholder}</text>`));
  if (!m) throw new Error(`the artwork has no "${placeholder}" field`);
  const attr = (name) => (new RegExp(`${name}="([^"]*)"`).exec(m[1]) || [])[1];
  const tr = /matrix\(1 0 0 1 ([\d.]+) ([\d.]+)\)/.exec(attr("transform") || "");
  const fontName = (attr("font-family") || "").replace(/'/g, "");
  if (!FONT[fontName]) throw new Error(`"${placeholder}" uses an unexpected font ${fontName}`);
  return {
    x: tr ? +tr[1] : 0,
    y: tr ? +tr[2] : 0,
    fill: attr("fill"),
    font: fontName,
    size: parseFloat(attr("font-size")),
    letterSpacing: parseFloat(attr("letter-spacing") || "0"),
  };
}

// The text box: left and width for every line; for the strip, also the guide
// box's top and bottom, which bound the name.
export function textBox(svg, format) {
  const f = FORMATS[format];
  if (f.box) return { left: f.box.x, width: f.box.width, top: null, bottom: null };
  const r = /<rect\b[^>]*x="([\d.]+)"[^>]*y="([\d.]+)"[^>]*fill="none"[^>]*width="([\d.]+)"[^>]*height="([\d.]+)"/.exec(svg);
  if (!r) throw new Error("the strip has no guide <rect> for its text box");
  return { left: +r[1], width: +r[3], top: +r[2], bottom: +r[2] + +r[4] };
}

function textEl(which, field, x, y, size, content) {
  return `<text data-field="${which}" x="${x}" y="${y}" text-anchor="middle" fill="${field.fill}" `
    + `font-family="${FONT[field.font].family}" font-weight="700" font-size="${size}" `
    + `letter-spacing="${spacingAt(field.letterSpacing, field.size, size)}">${content}</text>`;
}

// The filled artwork. `consented` is the adopter's display consent: the name is
// drawn only when it is exactly true AND the name is not blank. `date` is the
// site's existing long date (en-GB, e.g. "30 September 2026"); it is uppercased
// here. A blank date or reference omits that line. `colour` is gold (default)
// or navy. `uid` scopes the artwork's ids.
export function injectMark(svg, { format, label, name, consented, date, reference, colour = "gold", uid }) {
  if (!FORMATS[format]) throw new Error(`format must be square or strip, not ${JSON.stringify(format)}`);
  if (!MARK_LABELS.includes(label)) throw new Error(`label must be ADOPTER or OPERATOR, not ${JSON.stringify(label)}`);
  if (!COLOURS.includes(colour)) throw new Error(`colour must be gold or navy, not ${JSON.stringify(colour)}`);
  const f = FORMATS[format];
  if (!svg.includes(`viewBox="${f.viewBox}"`)) throw new Error(`the artwork is not the ${format}`);

  const L = readField(svg, PLACE.label);
  const N = readField(svg, PLACE.name);
  const D = readField(svg, PLACE.date);
  const R = readField(svg, PLACE.ref);
  const box = textBox(svg, format);
  const cx = Math.round((box.left + box.width / 2) * 100) / 100;

  const nameText = consented === true && String(name ?? "").trim() !== ""
    ? String(name).trim().replace(/\s+/g, " ").toUpperCase()
    : "";
  const dateText = String(date ?? "").trim() ? `${PLACE.date} ${String(date).trim().toUpperCase()}` : "";
  const refText = String(reference ?? "").trim() ? `${PLACE.ref} ${String(reference).trim()}` : "";

  const parts = [];
  parts.push(textEl("label", L, cx, L.y, fitSize(label, L.font, L.size, L.letterSpacing, box.width), label));

  const H = Number(f.viewBox.split(" ")[3]);
  // The vertical limit on the name, per format. Square: the reference, pushed
  // down by each extra name line, must stay inside the canvas. Strip: every
  // name line must stay inside the designer's guide box.
  const heightOk = f.flow === "push"
    ? (n, s) => R.y + (n - 1) * s * NAME_LINE_HEIGHT + R.size * DESCENT <= H
    : (n, s) => N.y + (n - 1) * s * NAME_LINE_HEIGHT + s * DESCENT <= box.bottom;

  // Square: the date and reference follow the name — down one line per extra
  // name line, or up into its place when there is no name. Strip: they never move.
  let shift = f.flow === "push" ? D.y - N.y : 0;
  if (nameText) {
    const { lines, size } = fitName(nameText, N.font, N.size, N.letterSpacing, box.width, f.nameLines, heightOk);
    const lh = Math.round(size * NAME_LINE_HEIGHT * 100) / 100;
    const tspans = lines.map((ln, i) => `<tspan x="${cx}" dy="${i === 0 ? 0 : lh}">${escapeXml(ln)}</tspan>`).join("");
    parts.push(textEl("name", N, cx, N.y, size, tspans));
    shift = f.flow === "push" ? -(lines.length - 1) * lh : 0;
  }
  const dateY = Math.round((D.y - shift) * 100) / 100;
  const refY = Math.round((R.y - shift) * 100) / 100;
  if (dateText) parts.push(textEl("date", D, cx, dateY, fitSize(dateText, D.font, D.size, D.letterSpacing, box.width), escapeXml(dateText)));
  if (refText) parts.push(textEl("ref", R, cx, refY, fitSize(refText, R.font, R.size, R.letterSpacing, box.width), escapeXml(refText)));

  let out = svg;
  for (const p of Object.values(PLACE)) out = out.replace(new RegExp(`<text\\b[^>]*>${p}</text>`), "");
  // The canvas never grows: the viewBox is untouched.
  out = out.replace("</svg>", `<g id="mark-fields">${parts.join("")}</g></svg>`);

  // Navy: every gold fill — shapes and fields alike — becomes navy; white stays.
  if (colour === "navy") out = out.replace(new RegExp(`fill="${GOLD}"`, "gi"), `fill="${NAVY}"`);

  // Scope ids so several Marks can sit inline in one document.
  const scope = uid || "m";
  for (const id of new Set([...out.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]))) {
    const e = id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`\\bid="${e}"`, "g"), `id="${id}_${scope}"`)
      .replace(new RegExp(`url\\(#${e}\\)`, "g"), `url(#${id}_${scope})`)
      .replace(new RegExp(`(xlink:href|href)="#${e}"`, "g"), `$1="#${id}_${scope}"`);
  }
  return out;
}
