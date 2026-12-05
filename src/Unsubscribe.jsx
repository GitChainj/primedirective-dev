// src/Unsubscribe.jsx — /unsubscribe (3d-c-c)
//
// Opened from the unsubscribe link in a stewardship mailing:
// /unsubscribe#ref=…&key=…. All wording and the request come from
// src/lib/unsubscribePage.js; this component only renders.
//
// The key is read from the fragment once per page load and cleared from the
// address bar straight away, held in this module's memory only. Opening the
// page sends nothing: the request is made only when the button is clicked,
// because mail scanners open links on their own.

import { useState } from "react";
import { LICENCE_LINE } from "./FoundationFooter.jsx";
import { UNSUB_TEXT, UNSUB_ERRORS, readLinkFromHash, stripLinkFromUrl, unsubscribe } from "./lib/unsubscribePage.js";

// Read once per page load. Cached here rather than in a hook, so a second render
// (React StrictMode renders twice in development) never sees the cleared fragment.
let takenLink;
function takeLink() {
  if (takenLink === undefined) {
    takenLink = readLinkFromHash(window.location.hash);
    stripLinkFromUrl(window);
  }
  return takenLink;
}

export default function Unsubscribe() {
  const link = takeLink();
  const [phase, setPhase] = useState(link ? "ready" : "error"); // ready | working | done | error
  const [error, setError] = useState(link ? "" : UNSUB_ERRORS.missing);

  const onClick = async () => {
    if (!link || phase === "working") return;
    setPhase("working");
    const outcome = await unsubscribe(link);
    if (outcome.kind === "done") {
      setPhase("done");
    } else {
      setError(outcome.text);
      setPhase("error");
    }
  };

  return (
    <div className="us-page">
      <style>{css}</style>

      <div className="us-header">
        <a href="/" className="us-home"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="us-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>{UNSUB_TEXT.title}</h1>
      </div>

      <div className="us-body">
        {(phase === "ready" || phase === "working") && (
          <div className="us-panel">
            <p>{UNSUB_TEXT.intro(link.ref)}</p>
            <p className="us-actions">
              <button type="button" className="us-button" disabled={phase === "working"} onClick={onClick}>
                {phase === "working" ? UNSUB_TEXT.working : UNSUB_TEXT.button}
              </button>
            </p>
          </div>
        )}

        {phase === "done" && (
          <div className="us-panel" role="status">
            <h2>{UNSUB_TEXT.successHeading}</h2>
            <p>{UNSUB_TEXT.successBody(link.ref)}</p>
          </div>
        )}

        {phase === "error" && (
          <div className="us-panel warn" role="alert">
            <p>{error}</p>
          </div>
        )}
      </div>

      <div className="us-footer">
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
.us-page { min-height:100vh; background:var(--cream); font-family:var(--sans); color:var(--text); }
.us-header {
  background:linear-gradient(170deg,var(--deep) 0%,var(--ocean) 50%,var(--mid) 100%);
  padding:3rem 1.5rem 2.5rem; text-align:center;
}
.us-home { display:inline-block; color:var(--gold); text-decoration:none; font-size:.85rem; letter-spacing:.06em; margin-bottom:1.2rem; opacity:.85; }
.us-home:hover { opacity:1; }
.us-mark { margin-bottom:.8rem; }
.us-header h1 { font-family:var(--serif); color:#fff; font-weight:300; font-size:clamp(1.5rem,4vw,2.2rem); letter-spacing:.04em; }
.us-body { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 1rem; }
.us-panel { background:#fff; border:1px solid rgba(0,0,0,.08); border-radius:12px; padding:1.75rem; }
.us-panel.warn { border-color:rgba(178,38,30,.35); background:rgba(178,38,30,.04); }
.us-panel h2 { font-family:var(--serif); font-size:1.4rem; color:var(--mid); margin:0 0 .6rem; }
.us-panel p { line-height:1.65; margin:0 0 .75rem; }
.us-panel p:last-child { margin-bottom:0; }
.us-actions { text-align:center; margin-top:1.25rem !important; }
.us-button { font-family:var(--sans); font-weight:700; font-size:.95rem; letter-spacing:.04em; background:var(--gold); color:var(--deep); border:none; border-radius:8px; padding:.9rem 1.9rem; cursor:pointer; }
.us-button:hover:not(:disabled) { background:var(--gold-light); }
.us-button:disabled { opacity:.5; cursor:default; }
.us-footer { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 3rem; text-align:center; }
.us-footer a { color:var(--sky); text-decoration:none; font-size:.9rem; }
.us-footer a:hover { color:var(--gold); }
.us-footer p { margin-top:.8rem; font-size:.8rem; color:var(--text-light); }
`;
