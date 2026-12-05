// src/LegalIndex.jsx — /legal: the dated versions of the legal documents.
// Served on both primedirective.dev/legal and conscience.wiki/legal. One
// component, two wrappers (the same pattern as TermsOfUse). It replaces the
// static public/legal/index.html; the frozen snapshots stay beside it at their
// own URLs. Plan: ~/Stewards-Desk/plans/legal-index-plan.md.
//
// Every row comes from src/legal/versions.js: each document's current version,
// then every PUBLISHED superseded version, newest first, linked to its frozen
// snapshot. noindex,follow (src/seo.js), as the static page was.

import WikiLayout from './wiki/WikiLayout.jsx';
import { LICENCE_LINE } from "./FoundationFooter.jsx";
import { LEGAL_DOCUMENTS, LAUNCH_DATE, longDate } from "./legal/versions.js";
import { REVISION, REVISION_DATE } from "./GoverningRegulations.jsx";

// Decision 4 (revised 2026-12-05).
export const INTRO = [
  "When we change one of these documents, the version it replaced is preserved here, dated, as it stood when it was replaced.",
  "Superseded versions are kept for reference only and are not in force.",
];

const css = `

:root {
  --deep: #0a1628;
  --ocean: #12243d;
  --mid: #1b3a5c;
  --sky: #2e6b9e;
  --gold: #d4a853;
  --gold-light: #f0d48a;
  --warm: #f5f0e8;
  --cream: #faf7f2;
  --text: #1a1a1a;
  --text-light: #6b7280;
  --serif: 'Cormorant Garamond', Georgia, serif;
  --sans: 'DM Sans', system-ui, sans-serif;
  --mono: 'JetBrains Mono', monospace;
}

* { margin: 0; padding: 0; box-sizing: border-box; }

/* register-page chrome (primedirective.dev) — matches the other inner pages */
.register-page {
  min-height: 100vh;
  background: var(--cream);
  font-family: var(--sans);
  color: var(--text);
}
.register-header {
  background: linear-gradient(170deg, var(--deep) 0%, var(--ocean) 50%, var(--mid) 100%);
  padding: 4rem 1.5rem 3rem;
  text-align: center;
  position: relative;
  overflow: hidden;
}
.register-header::before {
  content: ''; position: absolute; inset: 0;
  background: radial-gradient(ellipse at 40% 30%, rgba(212,168,83,0.06) 0%, transparent 60%);
}
.register-header-mark {
  font-size: 2rem; color: var(--gold); margin-bottom: 1rem;
  position: relative; animation: softpulse 4s ease-in-out infinite;
}
@keyframes softpulse { 0%,100% { opacity: 0.6; } 50% { opacity: 1; } }
.register-header h1 {
  font-family: var(--serif); color: white;
  font-size: clamp(1.6rem, 4vw, 2.4rem); font-weight: 300;
  letter-spacing: 0.04em; line-height: 1.3;
  position: relative;
  max-width: 760px; margin: 0 auto;
}
.register-header h1 strong { font-weight: 700; color: var(--gold-light); }
.header-home-link {
  position: absolute;
  top: 1.25rem;
  left: 1.5rem;
  font-family: var(--serif);
  font-size: 0.9rem;
  color: rgba(255,255,255,0.5);
  letter-spacing: 0.04em;
  text-decoration: none;
  z-index: 2;
  transition: color 0.2s;
}
.header-home-link:hover { color: var(--gold-light); }
.register-body {
  max-width: 760px;
  margin: 0 auto;
  padding: 3rem 1.5rem 4rem;
}
.register-footer {
  text-align: center;
  margin-top: 3rem;
  padding-top: 2rem;
  border-top: 1px solid rgba(0,0,0,0.08);
}
.register-footer a { color: var(--sky); text-decoration: none; font-size: 0.85rem; }
.register-footer p { color: var(--text-light); font-size: 0.75rem; margin-top: 0.5rem; }

/* ── Policy body (shared .tou-* styling) ── */
.tou-section { margin-bottom: 2.5rem; }
.tou-section p {
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.75;
  color: var(--text);
  margin-bottom: 1.1rem;
}
.tou-h2 {
  font-family: var(--serif);
  font-size: clamp(1.3rem, 3vw, 1.6rem);
  font-weight: 600;
  color: var(--mid);
  line-height: 1.25;
  margin-bottom: 0.6rem;
}
.tou-list {
  list-style: none;
  margin: 0 0 1.1rem;
}
.tou-list li {
  position: relative;
  padding: 0.35rem 0 0.35rem 1.5rem;
  font-family: var(--sans);
  font-size: 1rem;
  line-height: 1.6;
  color: var(--text);
}
.tou-list li::before {
  content: "▲";
  position: absolute;
  left: 0;
  top: 0.5rem;
  font-size: 0.6rem;
  color: var(--gold);
}
.tou-link {
  color: var(--sky);
  text-decoration: none;
  border-bottom: 1px solid rgba(46,107,158,0.4);
  transition: color 0.15s, border-color 0.15s;
}
.tou-link:hover { color: var(--gold); border-bottom-color: rgba(212,168,83,0.5); }
.legal-when { color: var(--text-light); }
.tou-divider {
  border: none;
  border-top: 1px solid rgba(0,0,0,0.07);
  margin: 2rem 0;
}
.legal-contact { font-size: 0.9rem; color: var(--text-light); }

@media (max-width: 600px) {
  .register-body { padding: 2.5rem 1.25rem 3rem; }
  .header-home-link { font-size: 0.8rem; top: 1rem; left: 1rem; }
}
`;

// The current version's label: the launch-date version of Terms, Privacy and
// the Licence; Revision 2 of the Regulations.
function currentLabel(doc) {
  if (doc.current.revision) return `Revision ${REVISION}, ${REVISION_DATE}`;
  return longDate(LAUNCH_DATE);
}

export default function LegalIndex({ wiki = false }) {
  const body = (
    <>
      <div className="tou-section">
        {INTRO.map((p, i) => <p key={i}>{p}</p>)}
      </div>

      {LEGAL_DOCUMENTS.map((doc) => (
        <div className="tou-section" key={doc.id} id={doc.id}>
          <h2 className="tou-h2">{doc.title}</h2>
          <ul className="tou-list">
            <li>
              <a href={doc.current.href} className="tou-link">{currentLabel(doc)}</a> (current)
            </li>
            {doc.superseded.map((v) => (
              <li key={v.href}>
                <a href={v.href} className="tou-link">{longDate(v.date)}</a>{" "}
                <span className="legal-when">· in force until {longDate(v.until)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}

      <hr className="tou-divider" />
      <p className="legal-contact">
        Privacy and data-subject requests:{" "}
        <a href="mailto:privacy@primedirective.dev" className="tou-link">privacy@primedirective.dev</a>
      </p>
    </>
  );

  // conscience.wiki/legal — wiki chrome.
  if (wiki) {
    return (
      <WikiLayout title={<>Previous <strong>versions</strong></>}>
        <style>{css}</style>
        {body}
      </WikiLayout>
    );
  }

  // primedirective.dev/legal — register-page chrome.
  return (
    <div className="register-page">
      <style>{css}</style>

      <div className="register-header">
        <a href="/" className="header-home-link"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="register-header-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>Previous <strong>versions</strong></h1>
      </div>

      <div className="register-body">
        {body}

        <div className="register-footer">
          <a href="/">← Back to primedirective.dev</a>
          <p>{LICENCE_LINE}</p>
        </div>
      </div>
    </div>
  );
}
