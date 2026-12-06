// src/ConscienceMark.jsx — the per-adopter Conscience Mark.
//
// One Mark, two labels (ADOPTER, OPERATOR), drawn from the designer's artwork
// (src/assets/conscience-mark/) by the field injector (src/lib/conscienceMark.js):
// the square on every page, the square and the centre strip as downloads. The
// name is drawn only with the adopter's display consent (`consented`), never
// otherwise. The label is decided by the caller, never here.
//
//   mode="interactive"  the Mark, a lightbox, and the downloads
//   mode="preview"      the Mark as the adoption form fills in, with its helper line
//   mode="display"      the Mark alone

import { useId, useMemo, useState, useEffect, useCallback } from "react";
import { injectMark, NAVY } from "./lib/conscienceMark.js";
import markSquare from "./assets/conscience-mark/conscience-mark-square.svg?raw";
import markStrip from "./assets/conscience-mark/conscience-mark-strip.svg?raw";

const ART = { square: markSquare, strip: markStrip };

// The downloads: the square and the centre strip, each in three versions.
export const DOWNLOAD_FORMATS = Object.freeze([
  { format: "square", label: "Square" },
  { format: "strip", label: "Horizontal" }, // the centre strip; "Horizontal" to the adopter
]);
export const DOWNLOAD_VERSIONS = Object.freeze([
  { id: "on-navy", label: "On navy", colour: "gold", background: NAVY },
  { id: "transparent", label: "Transparent (for dark backgrounds)", colour: "gold", background: null },
  { id: "navy", label: "Navy (for light backgrounds)", colour: "navy", background: null },
]);

// The preview's line follows the display-consent box: with consent, how the name
// will look; without, why there is no name.
export const PREVIEW_HELPER = "This is how your name will appear on your Conscience Mark. You can adjust it above.";
export const PREVIEW_NO_NAME = "Your name appears on your Conscience Mark only if you choose to show it.";

/* ---------------- PNG export ---------------- */

// The Mark's two typefaces, latin and latin-ext, from our own /fonts (a canvas
// cannot see the page's web fonts, so the export inlines them). If a fetch
// fails, that face falls back to the system font and the Mark still reads.
const LATIN = "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD";
const LATIN_EXT = "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF";
export const MARK_FONT_FILES = Object.freeze([
  { family: "Gelasio", url: "/fonts/gelasio/gelasio-normal-latin.woff2", range: LATIN },
  { family: "Gelasio", url: "/fonts/gelasio/gelasio-normal-latin-ext.woff2", range: LATIN_EXT },
  { family: "IBM Plex Mono", url: "/fonts/ibm-plex-mono/ibm-plex-mono-normal-latin.woff2", range: LATIN },
  { family: "IBM Plex Mono", url: "/fonts/ibm-plex-mono/ibm-plex-mono-normal-latin-ext.woff2", range: LATIN_EXT },
]);

let _fontCssPromise = null;
function embeddedFontCss() {
  if (_fontCssPromise) return _fontCssPromise;
  _fontCssPromise = Promise.all(MARK_FONT_FILES.map(async (f) => {
    try {
      const res = await fetch(f.url);
      if (!res.ok) return "";
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = "";
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return `@font-face{font-family:'${f.family}';font-weight:700;src:url(data:font/woff2;base64,${btoa(bin)}) format('woff2');unicode-range:${f.range};}`;
    } catch {
      return "";
    }
  })).then((rules) => rules.join(""));
  return _fontCssPromise;
}

function withFonts(svg, fontCss) {
  if (!fontCss) return svg;
  return svg.replace(/(<svg\b[^>]*>)/, `$1<style>${fontCss}</style>`);
}

async function svgToPngBlob(svg, { background } = {}) {
  const vb = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
  const w = Math.round(+vb[1]);
  const h = Math.round(+vb[2]);
  const scale = 2; // retina
  const full = withFonts(svg, await embeddedFontCss());
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(full);

  const img = new Image();
  img.decoding = "sync";
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = url;
  });

  const canvas = document.createElement("canvas");
  canvas.width = w * scale;
  canvas.height = h * scale;
  const ctx = canvas.getContext("2d");
  if (background) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// Reference is filename-safe already (UPD-2026-0001); keep its case as the
// grouping prefix so all of an adopter's files sort together in Downloads.
function refPrefix(reference) {
  return (String(reference).replace(/[^a-zA-Z0-9-]/g, "") || "UPD").slice(0, 40);
}

export function markFilename({ reference, format, version }) {
  return `${refPrefix(reference)}-conscience-mark-${format}-${version}.png`;
}

// A PNG of the Mark (the confirmation page's welcome-email attachment and the
// downloads). Same injector, same consent rule, same label as on screen.
export async function renderMarkPngBlob({
  format = "square", label, name, consented, date, reference, colour = "gold", background = null, uid = "png",
}) {
  const svg = injectMark(ART[format], { format, label, name, consented, date, reference, colour, uid });
  return svgToPngBlob(svg, { background });
}

/* ---------------- Component ---------------- */

const cssId = (id) => `m${id.replace(/[^a-zA-Z0-9]/g, "")}`;

export default function ConscienceMark({
  label,
  name,
  consented = false,
  date,
  reference,
  mode = "interactive",
  downloadNote = null, // a line shown above the downloads (interactive mode)
  alt = null,          // overrides the generated description (e.g. an example Mark)
}) {
  const uid = cssId(useId());
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(null);
  const [isTouch] = useState(
    () => typeof window !== "undefined" && ("ontouchstart" in window || navigator.maxTouchPoints > 0)
  );
  const enlargeLabel = isTouch ? "Tap to enlarge" : "Click to enlarge";

  const fields = { label, name: name || "", consented: consented === true, date: date || "", reference: reference || "" };
  const shownName = fields.consented && fields.name.trim() ? fields.name.trim() : "";

  // Redrawn from the same injector on every change, so what is shown is exactly
  // what is issued.
  const displaySvg = useMemo(
    () => injectMark(ART.square, { format: "square", ...fields, uid: `${uid}d` }),
    [fields.label, fields.name, fields.consented, fields.date, fields.reference, uid]
  );

  const altText = alt || ["UPD Certified AI Conscience Mark", fields.label, shownName,
    fields.date && `adopted ${fields.date}`, fields.reference && `reference ${fields.reference}`]
    .filter(Boolean).join(", ");

  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  const download = async (format, version) => {
    const v = DOWNLOAD_VERSIONS.find((d) => d.id === version);
    setBusy(`${format}-${version}`);
    try {
      const blob = await renderMarkPngBlob({ format, ...fields, colour: v.colour, background: v.background, uid: `${uid}${format}${version}` });
      triggerDownload(blob, markFilename({ reference: fields.reference, format, version }));
    } finally {
      setBusy(null);
    }
  };

  const frame = (
    <div className="cmark-frame" dangerouslySetInnerHTML={{ __html: displaySvg }} role="img" aria-label={altText} />
  );

  if (mode === "display") {
    return <div className="cmark"><style>{css}</style>{frame}</div>;
  }

  if (mode === "preview") {
    return (
      <div className="cmark">
        <style>{css}</style>
        {frame}
        <p className="cmark-helper">{fields.consented ? PREVIEW_HELPER : PREVIEW_NO_NAME}</p>
      </div>
    );
  }

  return (
    <div className="cmark">
      <style>{css}</style>

      <button type="button" className="cmark-frame cmark-trigger" onClick={() => setOpen(true)}
              aria-label={`${altText}. ${enlargeLabel}.`} dangerouslySetInnerHTML={{ __html: displaySvg }} />
      <button type="button" className="cmark-cue" onClick={() => setOpen(true)}>{enlargeLabel}</button>

      {downloadNote && <p className="cmark-dl-note">{downloadNote}</p>}
      <div className="cmark-downloads">
        {DOWNLOAD_FORMATS.map((f) => (
          <div className="cmark-dl-group" key={f.format} role="group" aria-label={`${f.label} downloads`}>
            <p className="cmark-dl-title">{f.label}</p>
            {DOWNLOAD_VERSIONS.map((v) => (
              <button key={v.id} type="button" className="cmark-dl" disabled={!!busy}
                      onClick={() => download(f.format, v.id)}>
                {busy === `${f.format}-${v.id}` ? "Preparing…" : v.label}
              </button>
            ))}
          </div>
        ))}
      </div>

      {open && (
        <div className="cmark-lightbox" onClick={close} role="dialog" aria-modal="true" aria-label={altText}>
          <button type="button" className="cmark-close" onClick={close} aria-label="Close">×</button>
          <div className="cmark-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <div className="cmark-frame" dangerouslySetInnerHTML={{ __html: displaySvg }} role="img" aria-label={altText} />
          </div>
        </div>
      )}
    </div>
  );
}

// On every page the Mark sits on a navy ground, as the "On navy" download does,
// so the gold reads whatever the page behind it.
const css = `
.cmark{ display:flex; flex-direction:column; align-items:center; }
.cmark-frame{ display:block; border:0; padding:18px; width:100%; max-width:360px; box-sizing:border-box;
  background:${NAVY}; border-radius:14px; box-shadow:0 10px 30px rgba(0,0,0,.25); }
.cmark-frame svg{ width:100%; height:auto; display:block; }
.cmark-trigger{ cursor:zoom-in; }
.cmark-cue{
  margin:.6rem 0 0; padding:0; border:0; background:none; font:inherit;
  font-size:.8rem; letter-spacing:.02em; color:var(--muted,#9fb0c8); opacity:.85; cursor:zoom-in;
}
.cmark-cue:hover{ opacity:1; text-decoration:underline; }
.cmark-helper{ margin:.9rem 0 0; text-align:center; font-size:.85rem; font-style:italic; color:var(--muted,#9fb0c8); max-width:36ch; }

.cmark-dl-note{ margin:1.1rem 0 0; text-align:center; font-family:var(--serif, Georgia, serif); font-style:italic; font-size:1rem; color:var(--gold,#d4a853); }
.cmark-dl-note + .cmark-downloads{ margin-top:.6rem; }
.cmark-downloads{ display:flex; flex-wrap:wrap; gap:1rem; justify-content:center; width:100%; max-width:560px; margin:1.1rem auto 0; }
.cmark-dl-group{ flex:1 1 240px; display:flex; flex-direction:column; gap:.45rem; }
.cmark-dl-title{ margin:0; font-size:.75rem; letter-spacing:.12em; text-transform:uppercase; color:var(--gold,#d4a853); text-align:center; }
.cmark-dl{
  font:inherit; font-size:.85rem; letter-spacing:.01em; cursor:pointer; text-align:center;
  padding:.55rem .9rem; border-radius:8px;
  border:1px solid rgba(212,168,83,.5); background:rgba(212,168,83,.08); color:var(--gold,#d4a853);
}
.cmark-dl:hover:not(:disabled){ background:rgba(212,168,83,.16); }
.cmark-dl:disabled{ opacity:.6; cursor:default; }

.cmark-lightbox{
  position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center;
  padding:4vmin; background:rgba(6,12,22,.86); backdrop-filter:blur(3px);
}
.cmark-close{
  position:absolute; top:2vmin; right:2.4vmin; font-size:2.2rem; line-height:1;
  border:0; background:none; color:#e8eaf0; cursor:pointer; opacity:.8;
}
.cmark-close:hover{ opacity:1; }
.cmark-lightbox-inner{ width:min(90vmin,800px); }
.cmark-lightbox-inner .cmark-frame{ max-width:none; }
`;
