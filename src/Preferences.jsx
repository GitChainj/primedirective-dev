// src/Preferences.jsx — /preferences (3d-c-b2)
//
// The adopter's own preferences page, opened from the link in the welcome email:
// /preferences#ref=…&key=…. All wording and every rule come from
// src/lib/preferencesPage.js; this component only renders and fetches.
//
// The key is read from the fragment once per page load and cleared from the
// address bar before any fetch. It is held in this module's memory only, never
// in storage, so a reload means opening the email link again. It travels to our
// proxy in the X-Prefs-Key header (read) and the request body (save), never in
// a URL.

import { useEffect, useRef, useState } from "react";
import { LICENCE_LINE } from "./FoundationFooter.jsx";
import {
  PREFS_TEXT, PREFS_ERRORS, readLinkFromHash, stripLinkFromUrl, keylessMessage,
  readErrorMessage, saveErrorMessage, stateFromRead, termLine, canTurnOn,
  saveBlocker, changedFields, saveBody, stateAfterSave, addressHint,
} from "./lib/preferencesPage.js";

// Read once per page load, before the first fetch. Cached here rather than in a
// hook, so a second render (React StrictMode renders twice in development)
// never sees the already-cleared fragment.
let takenLink;
function takeLink() {
  if (takenLink === undefined) {
    takenLink = readLinkFromHash(window.location.hash);
    stripLinkFromUrl(window);
  }
  return takenLink;
}
function navigationType() {
  try {
    return performance.getEntriesByType("navigation")[0]?.type;
  } catch {
    return undefined;
  }
}

const SWITCHES = [
  { field: "remind", label: PREFS_TEXT.reminderLabel },
  { field: "updates", label: PREFS_TEXT.updatesLabel },
];

export default function Preferences() {
  const link = takeLink();
  const [phase, setPhase] = useState(link ? "loading" : "error"); // loading | ready | error
  const [error, setError] = useState(link ? "" : keylessMessage(navigationType()));
  const [saved, setSaved] = useState(null); // the state as last read or saved
  const [draft, setDraft] = useState(null);
  const [showAddress, setShowAddress] = useState(false);
  const [addressLeft, setAddressLeft] = useState(false); // the field has been left (blur)
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState(null); // { kind: "ok" | "error", text }
  const readOnce = useRef(false);

  useEffect(() => {
    if (!link || readOnce.current) return;
    readOnce.current = true;
    (async () => {
      try {
        const res = await fetch(`/api/adopter-prefs?ref=${encodeURIComponent(link.ref)}`, {
          headers: { "X-Prefs-Key": link.key },
        });
        const body = await res.json().catch(() => null);
        const state = res.status === 200 ? stateFromRead(body) : null;
        if (!state) {
          setError(readErrorMessage(res.status === 200 ? 503 : res.status));
          setPhase("error");
          return;
        }
        setSaved(state);
        setDraft({ display: state.display, remind: state.remind, updates: state.updates, email: "" });
        setPhase("ready");
      } catch {
        setError(PREFS_ERRORS.readUnavailable);
        setPhase("error");
      }
    })();
  }, [link]);

  const live = saved ? canTurnOn(saved.lifecycle) : false;
  const set = (field, value) => {
    setNotice(null);
    setDraft((d) => ({ ...d, [field]: value }));
  };
  const after = saved && draft ? { ...saved, ...draft } : null;
  const blocker = after ? saveBlocker(saved, after) : "unchanged";
  const wantsAddress = after && (after.remind || after.updates) && !saved.hasEmail;
  const addressOpen = live && (showAddress || wantsAddress);

  const save = async () => {
    if (blocker || saving) return;
    const changes = changedFields(saved, after);
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/adopter-prefs", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(saveBody(link.ref, link.key, changes)),
      });
      const body = await res.json().catch(() => null);
      if (res.status >= 200 && res.status < 300 && body) {
        const next = stateAfterSave(saved, changes, body);
        setSaved(next);
        setDraft({ display: next.display, remind: next.remind, updates: next.updates, email: "" });
        setShowAddress(false);
        setAddressLeft(false);
        setNotice({ kind: "ok", text: PREFS_TEXT.saved });
      } else {
        setNotice({ kind: "error", text: saveErrorMessage(res.status) });
      }
    } catch {
      setNotice({ kind: "error", text: PREFS_ERRORS.saveFailed });
    } finally {
      setSaving(false);
    }
  };

  // A switch that is off cannot be turned on when the adoption has lapsed.
  const disabledFor = (field) => saving || (!live && !saved[field]);

  return (
    <div className="pf-page">
      <style>{css}</style>

      <div className="pf-header">
        <a href="/" className="pf-home"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="pf-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>{PREFS_TEXT.title}</h1>
      </div>

      <div className="pf-body">
        {phase === "loading" && <p className="pf-status" role="status">{PREFS_TEXT.loading}</p>}

        {phase === "error" && (
          <div className="pf-panel warn" role="alert">
            <p>{error}</p>
          </div>
        )}

        {phase === "ready" && saved && draft && (
          <>
            <p className="pf-ref">{PREFS_TEXT.referenceLine(saved.reference || link.ref)}</p>
            {termLine(saved) && <p className={live ? "pf-term" : "pf-term lapsed"}>{termLine(saved)}</p>}
            <p className="pf-intro">{PREFS_TEXT.intro}</p>

            <section className="pf-section" aria-labelledby="pf-email">
              <h2 id="pf-email">{PREFS_TEXT.emailHeading}</h2>
              {SWITCHES.map(({ field, label }) => (
                <label key={field} className="pf-switch">
                  <input
                    type="checkbox"
                    checked={draft[field]}
                    disabled={disabledFor(field)}
                    onChange={(e) => set(field, e.target.checked)}
                  />
                  <span>{label}</span>
                </label>
              ))}
              <p className="pf-note">{saved.hasEmail ? PREFS_TEXT.addressOnFile : PREFS_TEXT.noAddressOnFile}</p>
              {live && saved.hasEmail && !addressOpen && (
                <button type="button" className="pf-link-btn" onClick={() => setShowAddress(true)}>
                  {PREFS_TEXT.changeAddressLink}
                </button>
              )}
              {addressOpen && (
                <div className="pf-field">
                  <label htmlFor="pf-address">{PREFS_TEXT.addressFieldLabel}</label>
                  <input
                    id="pf-address"
                    type="email"
                    autoComplete="email"
                    value={draft.email}
                    disabled={saving}
                    aria-describedby="pf-address-hint pf-address-invalid"
                    onChange={(e) => { setAddressLeft(false); set("email", e.target.value); }}
                    onBlur={() => setAddressLeft(true)}
                  />
                  <p className="pf-hint" id="pf-address-hint">{PREFS_TEXT.addressFieldHint}</p>
                  {addressHint(draft.email, addressLeft) && (
                    <p className="pf-invalid" id="pf-address-invalid" role="alert">{addressHint(draft.email, addressLeft)}</p>
                  )}
                </div>
              )}
              <p className="pf-note">{PREFS_TEXT.erasureNote}</p>
            </section>

            <section className="pf-section" aria-labelledby="pf-display">
              <h2 id="pf-display">{PREFS_TEXT.displayHeading}</h2>
              <label className="pf-switch">
                <input
                  type="checkbox"
                  checked={draft.display}
                  disabled={disabledFor("display")}
                  onChange={(e) => set("display", e.target.checked)}
                />
                {/* The label and the sentence beneath it, inside the same label,
                    exactly as on /adopt (DISCLOSURE.optIns.display). */}
                <span>
                  {PREFS_TEXT.displayLabel}
                  <span className="pf-switch-consent">{PREFS_TEXT.displayConsent}</span>
                </span>
              </label>
              <p className="pf-note">{PREFS_TEXT.displayNote}</p>
            </section>

            <div className="pf-actions">
              <button type="button" className="pf-save" disabled={!!blocker || saving} onClick={save}>
                {saving ? PREFS_TEXT.saving : PREFS_TEXT.saveButton}
              </button>
              {notice && (
                <p className={notice.kind === "ok" ? "pf-notice ok" : "pf-notice warn"} role={notice.kind === "ok" ? "status" : "alert"}>
                  {notice.text}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      <div className="pf-footer">
        <p className="pf-footer-note">{PREFS_TEXT.footer}</p>
        <a href="/">← Back to primedirective.dev</a>
        <p>{LICENCE_LINE}</p>
      </div>
    </div>
  );
}

const css = `
:root {
  --deep:#0a1628; --ocean:#12243d; --mid:#1b3a5c; --sky:#2e6b9e;
  --gold:#d4a853; --gold-light:#f0d48a; --cream:#faf7f2;
  --text:#1a1a1a; --text-light:#6b7280;
  --serif:'Cormorant Garamond',Georgia,serif; --sans:'DM Sans',system-ui,sans-serif;
}
.pf-page { min-height:100vh; background:var(--cream); font-family:var(--sans); color:var(--text); }
.pf-header {
  background:linear-gradient(170deg,var(--deep) 0%,var(--ocean) 50%,var(--mid) 100%);
  padding:3rem 1.5rem 2.5rem; text-align:center;
}
.pf-home { display:inline-block; color:var(--gold); text-decoration:none; font-size:.85rem; letter-spacing:.06em; margin-bottom:1.2rem; opacity:.85; }
.pf-home:hover { opacity:1; }
.pf-mark { margin-bottom:.8rem; }
.pf-header h1 { font-family:var(--serif); color:#fff; font-weight:300; font-size:clamp(1.5rem,4vw,2.2rem); letter-spacing:.04em; }
.pf-body { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 1rem; }
.pf-status { text-align:center; color:var(--text-light); font-size:1.05rem; padding:3rem 0; }
.pf-ref { font-family:ui-monospace,Menlo,Consolas,monospace; color:var(--mid); font-size:.95rem; margin:0 0 .4rem; }
.pf-term { color:var(--text-light); margin:0 0 1.2rem; }
.pf-term.lapsed { color:#8a5a00; }
.pf-intro { line-height:1.65; margin:0 0 2rem; }
.pf-section { background:#fff; border:1px solid rgba(0,0,0,.08); border-radius:12px; padding:1.5rem 1.6rem; margin-bottom:1.5rem; }
.pf-section h2 { font-family:var(--serif); font-size:1.35rem; font-weight:600; color:var(--mid); margin:0 0 1rem; }
.pf-switch { display:flex; gap:.75rem; align-items:flex-start; line-height:1.55; margin-bottom:.9rem; cursor:pointer; }
.pf-switch input { margin-top:.3rem; width:1.05rem; height:1.05rem; accent-color:var(--mid); flex:none; }
.pf-switch input:disabled + span { color:var(--text-light); }
.pf-switch-consent { display:block; margin-top:.3rem; font-size:.85rem; line-height:1.55; color:var(--text-light); }
.pf-note { font-size:.9rem; line-height:1.6; color:var(--text-light); margin:.4rem 0 .6rem; }
.pf-hint { font-size:.85rem; color:var(--text-light); margin:.35rem 0 0; }
.pf-invalid { font-size:.85rem; color:#b3261e; margin:.35rem 0 0; }
.pf-field { margin:.6rem 0 .8rem; }
.pf-field label { display:block; font-size:.85rem; font-weight:600; color:var(--mid); margin-bottom:.3rem; }
.pf-field input { width:100%; box-sizing:border-box; font:inherit; padding:.6rem .75rem; border:1px solid rgba(0,0,0,.2); border-radius:8px; background:#fff; }
.pf-link-btn { background:none; border:none; padding:0; color:var(--sky); font:inherit; font-size:.9rem; cursor:pointer; text-decoration:underline; text-underline-offset:2px; }
.pf-link-btn:hover { color:var(--gold); }
.pf-actions { text-align:center; margin:2rem 0 1rem; }
.pf-save { font-family:var(--sans); font-weight:700; font-size:.95rem; letter-spacing:.04em; background:var(--gold); color:var(--deep); border:none; border-radius:8px; padding:.9rem 1.9rem; cursor:pointer; }
.pf-save:hover:not(:disabled) { background:var(--gold-light); }
.pf-save:disabled { opacity:.5; cursor:default; }
.pf-notice { margin:1rem auto 0; max-width:44ch; line-height:1.6; }
.pf-notice.ok { color:#1b7a4b; }
.pf-notice.warn { color:#b3261e; }
.pf-panel { background:#fff; border:1px solid rgba(0,0,0,.08); border-radius:12px; padding:1.75rem; }
.pf-panel.warn { border-color:rgba(178,38,30,.35); background:rgba(178,38,30,.04); }
.pf-panel p { line-height:1.65; margin:0; }
.pf-footer { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 3rem; text-align:center; }
.pf-footer-note { font-size:.9rem; color:var(--text); margin:0 0 1rem; line-height:1.6; }
.pf-footer a { color:var(--sky); text-decoration:none; font-size:.9rem; }
.pf-footer a:hover { color:var(--gold); }
.pf-footer p { margin-top:.8rem; font-size:.8rem; color:var(--text-light); }
`;
