// src/wiki/NameSaltCheck.jsx — "Check a name and salt", on the verify page.
//
// Anyone who holds the name and salt behind a ledger commitment can check them
// here. The check runs ENTIRELY in this browser, through the same
// src/lib/adopterCommitment.js the adoption uses to make the commitment:
//   - nothing is sent: no fetch, no form submission (no action, and the inputs
//     carry no name attribute, so a browser has nothing to submit);
//   - nothing is stored: no localStorage, sessionStorage or cookie;
//   - nothing reaches the address bar: the page URL is never written here.
// The answer is "matches", "does not match", or that the salt is not in the
// shape the confirmation page shows — never anything about the record beyond it.
// Mounted with key={reference}, so the fields and the result clear whenever the
// record changes.

import { useState, useEffect, useRef } from "react";
import { checkNameAndSalt } from "../lib/adopterCommitment.js";
import { CHECK_TEXT, CHECK_ANCHOR } from "../lib/nameSaltCheckText.js";

export const nameSaltCheckCss = `
.nsc { max-width:620px; margin:2.25rem auto 0; padding-top:1.75rem; border-top:1px solid rgba(255,255,255,.08); }
.nsc-h { font-family:var(--serif); font-size:1.35rem; color:var(--cream); margin:0 0 .6rem; }
.nsc-intro { font-size:.92rem; line-height:1.6; color:rgba(232,234,240,.78); margin:0 0 1.1rem; }
.nsc-form { display:flex; flex-direction:column; gap:.8rem; }
.nsc-label { display:flex; flex-direction:column; gap:.35rem; font-size:.78rem; letter-spacing:.06em; color:var(--gold-light); }
.nsc-form input {
  font-family:var(--mono); font-size:.95rem; color:#fff; background:rgba(255,255,255,.06);
  border:1px solid rgba(212,168,83,.35); border-radius:8px; padding:.75rem .9rem;
}
.nsc-form input:focus { outline:none; border-color:var(--gold); background:rgba(255,255,255,.09); }
.nsc-form button {
  align-self:flex-start; background:var(--gold); color:var(--deep); border:none; border-radius:8px;
  padding:.7rem 2rem; font-family:var(--sans); font-weight:700; font-size:.78rem; letter-spacing:.1em;
  text-transform:uppercase; cursor:pointer;
}
.nsc-form button:disabled { opacity:.5; cursor:not-allowed; }
.nsc-result { margin:1rem 0 0; font-size:.95rem; line-height:1.55; }
.nsc-result.match { color:#9fd8a8; }
.nsc-result.no-match, .nsc-result.bad-salt { color:#f0c27a; }
.nsc-how { margin:1.1rem 0 0; font-size:.8rem; line-height:1.6; color:rgba(232,234,240,.55); }
`;

export default function NameSaltCheck({ commitment }) {
  const [name, setName] = useState("");
  const [salt, setSalt] = useState("");
  const [result, setResult] = useState(null); // null | "match" | "no_match" | "bad_salt"
  const [busy, setBusy] = useState(false);
  const sectionRef = useRef(null);

  // Arriving from the ledger or the salt panel (#check): bring the section into
  // view once the record has rendered. Reads the address; never writes it.
  useEffect(() => {
    if (typeof window !== "undefined" && window.location.hash === `#${CHECK_ANCHOR}` && sectionRef.current) {
      sectionRef.current.scrollIntoView({ block: "start" });
    }
  }, []);

  const onSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const out = await checkNameAndSalt({ name, salt, commitment });
      setResult(out.result);
    } finally {
      setBusy(false);
    }
  };
  // Editing either field clears a previous answer, so it never describes
  // different input from what is now shown.
  const edit = (setter) => (e) => { setter(e.target.value); setResult(null); };

  return (
    <section className="nsc" id={CHECK_ANCHOR} ref={sectionRef} aria-labelledby="nsc-h">
      <style>{nameSaltCheckCss}</style>
      <h2 className="nsc-h" id="nsc-h">{CHECK_TEXT.heading}</h2>
      <p className="nsc-intro">{CHECK_TEXT.intro}</p>
      <form className="nsc-form" onSubmit={onSubmit} noValidate>
        <label className="nsc-label">
          {CHECK_TEXT.nameLabel}
          <input type="text" value={name} onChange={edit(setName)} autoComplete="off" spellCheck={false} />
        </label>
        <label className="nsc-label">
          {CHECK_TEXT.saltLabel}
          <input type="text" value={salt} onChange={edit(setSalt)} autoComplete="off" spellCheck={false} inputMode="text" />
        </label>
        <button type="submit" disabled={busy || !name.trim() || !salt.trim()}>{CHECK_TEXT.button}</button>
      </form>
      <div aria-live="polite">
        {result === "match" && <p className="nsc-result match"><strong>{CHECK_TEXT.matchLead}</strong> {CHECK_TEXT.match}</p>}
        {result === "no_match" && <p className="nsc-result no-match"><strong>{CHECK_TEXT.noMatchLead}</strong> {CHECK_TEXT.noMatch}</p>}
        {result === "bad_salt" && <p className="nsc-result bad-salt">{CHECK_TEXT.badSalt}</p>}
      </div>
      <p className="nsc-how"><em>{CHECK_TEXT.howLabel}</em> {CHECK_TEXT.how}</p>
    </section>
  );
}
