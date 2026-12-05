// src/GoverningRegulations.jsx
// The Governing Regulations of the UPD Certified AI Conscience Mark — served on
// both primedirective.dev/governing-regulations and
// conscience.wiki/governing-regulations. One component, two wrappers (the same
// pattern as TermsOfUse, PrivacyPolicy and CertificationLicence); no redirect.
// The canonical address is https://www.primedirective.dev/governing-regulations
// on both hosts (src/seo.js; www is the host that serves pages, the apex
// redirects to it), which is also the permanent URL the attestation's
// governing_regulations_url carries.
//
// The text is the frozen, approved Revision 2 (src/legal/governing-regulations-rev2.md,
// sha256 pinned in test/governing-regulations.test.js), rendered as data by
// src/lib/regulationsMarkdown.js. Nothing is retyped here and no links are
// added inside the text, so the published words are exactly the approved ones.
// The .tou-* CSS classes are copied (not imported), as on the other policy pages.

import WikiLayout from './wiki/WikiLayout.jsx';
import { LICENCE_LINE, LICENCE_SHORT } from "./FoundationFooter.jsx";
import { renderRegulations, runsText } from "./lib/regulationsMarkdown.js";
import REV2_TEXT from "./legal/governing-regulations-rev2.md?raw";

export const REVISION = 2;
// Set in the launch-date commit to launch day (decided 2026-12-05). The page
// does not go live while this placeholder stands (test 7 in that commit).
export const REVISION_DATE = "{REVISION_DATE}";

const DOC = renderRegulations(REV2_TEXT);
// The source's line 3 ("Issued by … · Revision 2") is the header tagline; the
// body renders every block after it.
const TAGLINE = runsText(DOC.blocks[0].runs);
const BODY = DOC.blocks.slice(1);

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
html { scroll-behavior: smooth; }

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
  position: relative; margin-bottom: 0.75rem;
  max-width: 760px; margin-left: auto; margin-right: auto;
}
.register-header h1 strong { font-weight: 700; color: var(--gold-light); }
.register-header p {
  font-family: var(--serif); font-style: italic;
  color: rgba(255,255,255,0.65);
  font-size: 1rem; max-width: 600px;
  margin: 0 auto; line-height: 1.6;
  position: relative;
}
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
.tou-meta {
  font-family: var(--mono);
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  color: var(--text-light);
  margin-bottom: 0.5rem;
}
.tou-section { margin-bottom: 2.5rem; }
.tou-h2 {
  font-family: var(--serif);
  font-size: clamp(1.4rem, 3vw, 1.9rem);
  font-weight: 600;
  color: var(--mid);
  line-height: 1.25;
  letter-spacing: 0.01em;
  margin-bottom: 1.1rem;
  scroll-margin-top: 1.5rem;
}
.tou-section p {
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.75;
  color: var(--text);
  margin-bottom: 1.1rem;
}
.tou-ol {
  margin: 0 0 1.1rem 1.4rem;
  padding: 0;
}
.tou-ol li {
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.7;
  color: var(--text);
  padding: 0.3rem 0;
}
.tou-callout {
  background: var(--warm);
  border-left: 3px solid var(--gold);
  border-radius: 0 8px 8px 0;
  padding: 1.5rem 1.5rem;
  margin: 0 0 1.5rem;
}
.tou-section .tou-callout p { margin-bottom: 0; }
.tou-divider {
  border: none;
  border-top: 1px solid rgba(0,0,0,0.07);
  margin: 2.5rem 0;
}

.tou-closing {
  text-align: center;
  margin-top: 2rem;
}
.tou-closing .tou-closing-mark {
  font-style: normal;
  font-family: var(--mono);
  font-size: 0.75rem;
  letter-spacing: 0.06em;
  color: var(--text-light);
}

@media (max-width: 600px) {
  .register-body { padding: 2.5rem 1.25rem 3rem; }
  .tou-h2 { font-size: 1.3rem; }
  .tou-section p, .tou-ol li { font-size: 1rem; }
  .header-home-link { font-size: 0.8rem; top: 1rem; left: 1rem; }
}
`;

// Runs as text, with <strong> / <em> for **bold** / *italic*. Every string is
// passed to React as text, which escapes it.
function Runs({ runs }) {
  return runs.map((r, i) => {
    let node = r.text;
    if (r.italic) node = <em>{node}</em>;
    if (r.bold) node = <strong>{node}</strong>;
    return <span key={i}>{node}</span>;
  });
}

function Block({ block }) {
  switch (block.type) {
    case "heading":
      return <h2 className="tou-h2" id={block.id}>{block.number} · {block.title}</h2>;
    case "divider":
      return <hr className="tou-divider" />;
    case "paragraph":
      return <p><Runs runs={block.runs} /></p>;
    case "quote":
      return <blockquote className="tou-callout"><p><Runs runs={block.runs} /></p></blockquote>;
    case "list":
      return (
        <ol className="tou-ol">
          {block.items.map((runs, i) => <li key={i}><Runs runs={runs} /></li>)}
        </ol>
      );
    default:
      throw new Error(`GoverningRegulations: unknown block type ${block.type}`);
  }
}

export default function GoverningRegulations({ wiki = false }) {
  const body = (
    <>
      <div className="tou-meta">Revision {REVISION} · {REVISION_DATE}</div>

      <div className="tou-section">
        {BODY.map((block, i) => <Block key={i} block={block} />)}
      </div>

      <div className="tou-closing">
        <p className="tou-closing-mark">primedirective.dev · conscience.wiki · {LICENCE_SHORT}</p>
      </div>
    </>
  );

  // conscience.wiki/governing-regulations — wiki chrome.
  if (wiki) {
    return (
      <WikiLayout
        title={<>Governing <strong>Regulations</strong></>}
        tagline={TAGLINE}
      >
        <style>{css}</style>
        {body}
      </WikiLayout>
    );
  }

  // primedirective.dev/governing-regulations — register-page chrome.
  return (
    <div className="register-page">
      <style>{css}</style>

      <div className="register-header">
        <a href="/" className="header-home-link"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="register-header-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>Governing <strong>Regulations</strong></h1>
        <p>{TAGLINE}</p>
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
