// src/wiki/DisplayNameInfo.jsx
//
// Shared pieces for rendering an opt-in displayed name: the "not verified" note
// text, the per-name info affordance, and one set of styles. Used by the ledger
// (note + icon) and the verify page (note only).

import { useState } from "react";

export const NAMES_NOT_VERIFIED =
  "Names are shown as given by adopters and are not verified by the Foundation.";

// Info affordance beside a displayed name: shows the note on hover and focus
// (CSS) and on tap (click toggles). Escape closes it; blur closes it only when
// focus actually leaves the control, so a keyboard user is not cut off early.
export function NameInfo() {
  const [open, setOpen] = useState(false);
  return (
    <span
      className="dn-info-wrap"
      onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}
      onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    >
      <button
        type="button"
        className="dn-info"
        aria-label={NAMES_NOT_VERIFIED}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >i</button>
      <span className={"dn-info-tip" + (open ? " open" : "")} role="tooltip">{NAMES_NOT_VERIFIED}</span>
    </span>
  );
}

// The single set of styles, included once by each page that uses NameInfo. Relies
// on the --sans / --cream / --gold design tokens both pages already define.
export const nameInfoCss = `
.dn-info-wrap { position:relative; display:inline-flex; margin-left:.4rem; vertical-align:middle; }
.dn-info {
  width:1.1rem; height:1.1rem; border-radius:50%; cursor:pointer; padding:0;
  border:1px solid rgba(232,234,240,.4); background:transparent; color:rgba(232,234,240,.7);
  font:600 .72rem/1 var(--sans); display:inline-flex; align-items:center; justify-content:center;
}
.dn-info:hover, .dn-info:focus-visible { color:var(--cream); border-color:var(--gold); }
.dn-info-tip {
  display:none; position:absolute; top:130%; left:0; z-index:5; width:min(18rem,70vw);
  padding:.5rem .65rem; border-radius:7px; background:#12243d; border:1px solid rgba(212,168,83,.35);
  color:var(--cream); font:400 .8rem/1.45 var(--sans); box-shadow:0 6px 20px rgba(0,0,0,.35);
}
.dn-info-wrap:hover .dn-info-tip, .dn-info-wrap:focus-within .dn-info-tip, .dn-info-tip.open { display:block; }
`;
