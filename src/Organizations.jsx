import { LICENCE_LINE } from "./FoundationFooter.jsx";
import ConscienceMark from "./ConscienceMark.jsx";
import MarkScope from "./MarkScope.jsx";

// The caption under the example Mark (approved 2026-12-06). The Mark carries a
// verification reference, never a hash (Bylaw 11.4).
export const ORG_MARK_CAPTION =
  "The Mark your organisation receives carries its adoption date and verification reference, " +
  "which anyone can check at conscience.wiki/verify, and its name if you choose to show it. " +
  "It bears OPERATOR once we have confirmed your registration and you have declared the Platform Rule.";

// Today, in the site's long date format, for the example Mark.
const EXAMPLE_DATE = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" }).format(new Date());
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

.register-page {
  min-height: 100vh;
  background: var(--cream);
  font-family: var(--sans);
  color: var(--text);
}

/* Header */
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
.header-home-link:hover {
  color: var(--gold-light);
}

/* Body container */
.register-body {
  max-width: 760px;
  margin: 0 auto;
  padding: 3rem 1.5rem 4rem;
}

/* Section blocks */
.org-section {
  margin-bottom: 2.75rem;
}
.org-section:last-of-type {
  margin-bottom: 0;
}
.register-section-label {
  font-size: 0.7rem; letter-spacing: 0.25em;
  text-transform: uppercase; color: var(--gold);
  font-weight: 600; margin-bottom: 0.5rem;
}
.register-section-title {
  font-family: var(--serif);
  font-size: 1.5rem;
  color: var(--mid);
  font-weight: 600;
  margin-bottom: 1rem;
  letter-spacing: 0.02em;
}
.org-body-text {
  font-size: 1rem;
  line-height: 1.8;
  color: var(--text-light);
}
.org-body-text + .org-body-text { margin-top: 1rem; }

/* Bullet list with sparkle bullets */
.org-list {
  list-style: none;
  margin-top: 1rem;
}
.org-list li {
  position: relative;
  padding: 0.85rem 0 0.85rem 1.75rem;
  font-size: 1rem;
  color: var(--text);
  line-height: 1.6;
  border-bottom: 1px solid rgba(0,0,0,0.06);
}
.org-list li:last-child { border-bottom: none; }
.org-list li::before {
  content: '✦';
  position: absolute;
  left: 0;
  top: 0.85rem;
  color: var(--gold);
  font-size: 0.85rem;
  line-height: 1.6;
}

/* Three-step process */
.org-steps {
  margin-top: 1rem;
}
.org-step {
  display: grid;
  grid-template-columns: 60px 1fr;
  gap: 1.25rem;
  align-items: baseline;
  padding: 1.1rem 0;
  border-bottom: 1px solid rgba(0,0,0,0.06);
}
.org-step:last-child { border-bottom: none; }
.org-step-num {
  font-family: var(--serif);
  font-size: 1.8rem;
  font-weight: 300;
  color: var(--gold);
  line-height: 1;
  letter-spacing: 0.02em;
}
.org-step-title {
  font-family: var(--serif);
  font-size: 1.15rem;
  font-weight: 500;
  color: var(--mid);
  line-height: 1.4;
}

/* CTA buttons */
.org-cta-buttons {
  display: flex;
  gap: 1rem;
  justify-content: center;
  flex-wrap: wrap;
  margin: 3rem 0 1rem;
}
.org-btn-primary,
.org-btn-secondary {
  display: inline-block;
  padding: 0.9rem 1.75rem;
  border-radius: 8px;
  text-decoration: none;
  font-weight: 700;
  font-size: 0.88rem;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  transition: all 0.2s;
  font-family: var(--sans);
}
.org-btn-primary {
  background: var(--gold);
  color: var(--deep);
  border: 1.5px solid var(--gold);
}
.org-btn-primary:hover {
  background: var(--gold-light);
  border-color: var(--gold-light);
  transform: translateY(-1px);
  box-shadow: 0 8px 24px rgba(212,168,83,0.25);
}
.org-btn-secondary {
  background: transparent;
  color: var(--mid);
  border: 1.5px solid var(--gold);
}
.org-btn-secondary:hover {
  background: rgba(212,168,83,0.08);
  color: var(--gold);
  transform: translateY(-1px);
}

/* Divider */
.register-divider {
  border: none;
  border-top: 1px solid rgba(0,0,0,0.08);
  margin: 2.5rem 0;
}

/* Footer */
.register-footer {
  text-align: center;
  margin-top: 3rem;
  padding-top: 2rem;
  border-top: 1px solid rgba(0,0,0,0.08);
}
.register-footer a {
  color: var(--sky);
  text-decoration: none;
  font-size: 0.85rem;
}
.register-footer p {
  color: var(--text-light);
  font-size: 0.75rem;
  margin-top: 0.5rem;
}

/* Diamond trust symbol */
.org-trust-symbol {
  text-align: center;
  margin-top: 2.5rem;
}
.org-trust-symbol-img {
  width: min(280px, 100%);
  height: auto;
  display: inline-block;
}
.org-trust-symbol-note {
  font-family: var(--serif);
  font-style: italic;
  font-size: 0.9rem;
  color: var(--text-light);
  margin: 1rem auto 0;
  max-width: 30em;
  line-height: 1.6;
}

@media (max-width: 600px) {
  .org-step { grid-template-columns: 40px 1fr; gap: 1rem; }
  .org-step-num { font-size: 1.5rem; }
  .org-step-title { font-size: 1.05rem; }
  .org-cta-buttons { flex-direction: column; align-items: stretch; }
  .org-btn-primary, .org-btn-secondary { text-align: center; }
  .header-home-link { font-size: 0.8rem; top: 1rem; left: 1rem; }
}
`;

export default function Organizations() {
  return (
    <div className="register-page">
      <style>{css}</style>

      <div className="register-header">
        <a href="/" className="header-home-link"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="register-header-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>For <strong>Organizations</strong></h1>
        <p>Integrate the Universal Primary Directive into your AI systems.</p>
      </div>

      <div className="register-body">

        <div className="org-section">
          <div className="register-section-label">Why It Matters</div>
          <div className="register-section-title">A public, verifiable covenant</div>
          <p className="org-body-text">
            Organizations deploying AI systems carry a responsibility that extends beyond compliance.
            The Universal Primary Directive offers a public, verifiable covenant — grounded in the
            Five Universal Truths drawn from 190+ wisdom traditions — that gives your AI systems
            a conscience that holds when no one is watching.
          </p>
          <p className="org-body-text">
            Adoption is not a legal instrument. It is a statement of values, publicly verifiable,
            permanently recorded.
          </p>
        </div>

        <hr className="register-divider" />

        <div className="org-section">
          <div className="register-section-label">What It Means</div>
          <div className="register-section-title">What adoption means for your organization</div>
          <ul className="org-list">
            <li>A conscience for your AI systems — one that holds when no one is watching.</li>
            <li>Your organisation receives the Conscience Mark.</li>
            <li>Adoption is recorded in the public ledger.</li>
            <li>Use the Conscience Mark in your communications and product documentation.</li>
            <li>Your organization joins a growing community of responsible AI stewards.</li>
          </ul>
        </div>

        <hr className="register-divider" />

        <div className="org-section">
          <div className="register-section-label">Why Adopt Now</div>
          <div className="register-section-title">The public standard for AI conscience</div>
          <p className="org-body-text">
            SOC 2 tells the world your systems are secure. B Corp tells the world your
            business is ethical. The Universal Primary Directive tells the world your AI
            operates by a conscience anyone can verify.
          </p>
          <p className="org-body-text">
            SOC 2 started as voluntary. Then it became expected. Then it became required.
            The organisations that adopt the Directive now will be the ones trusted later.
          </p>
          <div className="org-trust-symbol">
            {/* An example Mark, bearing OPERATOR (approved 2026-12-06). */}
            <div className="org-trust-symbol-img">
              <ConscienceMark
                mode="display"
                label="OPERATOR"
                name="Your organisation"
                consented={true}
                date={EXAMPLE_DATE}
                reference="UPD-2026-0000"
                alt="The UPD Certified AI Conscience Mark"
              />
            </div>
            <p className="org-trust-symbol-note">{ORG_MARK_CAPTION}</p>
            {/* Governing Regulations §4.7: the short form wherever the Mark appears. */}
            <MarkScope variant="short" />
          </div>
        </div>

        <hr className="register-divider" />

        <div className="org-section">
          <div className="register-section-label">How to Begin</div>
          <div className="register-section-title">A three-step process</div>
          <div className="org-steps">
            <div className="org-step">
              <div className="org-step-num">1</div>
              <div className="org-step-title">Read the Covenant and the Five Universal Truths.</div>
            </div>
            <div className="org-step">
              <div className="org-step-num">2</div>
              <div className="org-step-title">Register your AI system via Article VI.</div>
            </div>
            <div className="org-step">
              <div className="org-step-num">3</div>
              <div className="org-step-title">Receive your Conscience Mark (Operator) and public ledger entry.</div>
            </div>
          </div>
        </div>

        <div className="org-cta-buttons">
          <a href="/adopt" className="org-btn-primary">Adopt as an Organisation</a>
          <a href="/#directive" className="org-btn-secondary">Read the Covenant</a>
        </div>

        <div className="register-footer">
          <a href="/">← Back to primedirective.dev</a>
          <p>{LICENCE_LINE}</p>
        </div>
      </div>
    </div>
  );
}
