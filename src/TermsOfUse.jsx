// src/TermsOfUse.jsx
// Terms of Use — served on both primedirective.dev/terms and
// conscience.wiki/terms. One component, two wrappers (same pattern as
// DeployPage): register-page chrome on primedirective.dev, WikiLayout on
// conscience.wiki. Content is verbatim from the stewardship's TOU draft.

import WikiLayout from './wiki/WikiLayout.jsx';
import { ATTRIBUTION, LICENCE_LINE, LICENCE_SHORT } from "./FoundationFooter.jsx";
import MarkScope from "./MarkScope.jsx";

const LAST_UPDATED = "11 November 2026";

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

/* ── Terms of Use body ── */
.tou-meta {
  font-family: var(--mono);
  font-size: 0.8rem;
  letter-spacing: 0.04em;
  color: var(--text-light);
  margin-bottom: 0.5rem;
}
.tou-subtitle {
  font-family: var(--sans);
  font-size: 0.95rem;
  color: var(--text-light);
  margin-bottom: 2rem;
}

.tou-callout {
  background: var(--warm);
  border-left: 3px solid var(--gold);
  border-radius: 0 8px 8px 0;
  padding: 1.5rem 1.5rem;
  margin-bottom: 2.5rem;
}
.tou-callout h2 {
  font-family: var(--serif);
  font-size: 1.3rem;
  font-weight: 600;
  color: var(--mid);
  margin-bottom: 0.75rem;
}
.tou-callout p {
  font-family: var(--sans);
  font-size: 1rem;
  line-height: 1.7;
  color: var(--text);
  margin-bottom: 0.9rem;
}
.tou-callout p:last-child { margin-bottom: 0; }

.tou-section { margin-bottom: 2.5rem; }
.tou-h2 {
  font-family: var(--serif);
  font-size: clamp(1.4rem, 3vw, 1.9rem);
  font-weight: 600;
  color: var(--mid);
  line-height: 1.25;
  letter-spacing: 0.01em;
  margin-bottom: 1.1rem;
}
.tou-h3 {
  font-family: var(--sans);
  font-size: 1rem;
  font-weight: 700;
  color: var(--mid);
  letter-spacing: 0.01em;
  margin: 1.5rem 0 0.6rem;
}
.tou-section p {
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.75;
  color: var(--text);
  margin-bottom: 1.1rem;
}
.tou-section p:last-child { margin-bottom: 0; }
.tou-list {
  list-style: none;
  margin: 0 0 1.1rem;
}
.tou-list li {
  position: relative;
  padding: 0.4rem 0 0.4rem 1.5rem;
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.7;
  color: var(--text);
}
.tou-list li::before {
  content: "▲";
  position: absolute;
  left: 0;
  top: 0.55rem;
  font-size: 0.65rem;
  color: var(--gold);
}
.tou-why {
  color: var(--text-light);
}
.tou-why strong { color: var(--mid); }
.tou-link {
  color: var(--sky);
  text-decoration: none;
  border-bottom: 1px solid rgba(46,107,158,0.4);
  transition: color 0.15s, border-color 0.15s;
}
.tou-link:hover { color: var(--gold); border-bottom-color: rgba(212,168,83,0.5); }

.tou-divider {
  border: none;
  border-top: 1px solid rgba(0,0,0,0.07);
  margin: 2.5rem 0;
}

/* Section 12 — the human section, warmer */
.tou-section-human {
  background: var(--warm);
  border: 1px solid rgba(212,168,83,0.25);
  border-radius: 12px;
  padding: 2rem;
  margin-bottom: 2.5rem;
}
.tou-section-human .tou-h2 { color: var(--mid); }
.tou-section-human p {
  font-family: var(--serif);
  font-size: 1.15rem;
  line-height: 1.75;
  color: var(--text);
}

.tou-closing {
  text-align: center;
  margin-top: 2rem;
}
.tou-closing p {
  font-family: var(--serif);
  font-style: italic;
  font-size: 1.05rem;
  line-height: 1.7;
  color: var(--mid);
  margin-bottom: 0.5rem;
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
  .tou-section p, .tou-list li { font-size: 1rem; }
  .header-home-link { font-size: 0.8rem; top: 1rem; left: 1rem; }
  .tou-section-human { padding: 1.5rem; }
}
`;

const MAILTO = (
  <a href="mailto:human@primedirective.dev" className="tou-link">human@primedirective.dev</a>
);

// Data-subject requests have their own channel so they are never lost in general
// correspondence, and so the one-month response clock starts at a known mailbox.
// Mirrors the constant in PrivacyPolicy.jsx.
const PRIVACY_MAILTO = (
  <a href="mailto:privacy@primedirective.dev" className="tou-link">privacy@primedirective.dev</a>
);

export default function TermsOfUse({ wiki = false }) {
  const body = (
    <>
      <div className="tou-meta">Last updated: {LAST_UPDATED}</div>
      <div className="tou-subtitle">
        primedirective.dev · conscience.wiki — <em>The Universal Primary Directive</em>
      </div>

      {/* A Note Before We Begin — callout */}
      <div className="tou-callout">
        <h2>A Note Before We Begin</h2>
        <p>
          Most Terms of Use are written to protect the platform from its users. These
          are written to protect a public standard — and everyone who relies on it —
          from misuse, misrepresentation, and capture. We've tried to keep the language
          clear and honest, because the Directive itself was written that way.
        </p>
        <p>
          If something in these terms doesn't make sense, email {MAILTO} and we'll
          explain it plainly.
        </p>
      </div>

      {/* 1 */}
      <div className="tou-section">
        <h2 className="tou-h2">1. What These Terms Cover</h2>
        <p>These terms govern your use of:</p>
        <ul className="tou-list">
          <li>
            <strong>primedirective.dev</strong> — the home of the Universal Primary
            Directive (UPD), including the adoption ceremony, the Conscience text, the
            deployment guides, and all related content
          </li>
          <li>
            <strong>conscience.wiki</strong> — the community knowledge base for AI
            conscience, including the Five Truths commentary, the Safe Word tracker, the
            contribution system, and all community-submitted content
          </li>
        </ul>
        <p>
          Together, these are referred to as "the Sites." The Sites are operated by the
          Universal Primary Directive Foundation ("we," "us," "the Foundation").
        </p>
        <p>
          By using the Sites, you agree to these terms. If you don't agree, you're
          welcome to read the Directive's content elsewhere — it's CC BY 4.0 and
          freely available.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 2 */}
      <div className="tou-section">
        <h2 className="tou-h2">2. The Content: What's Open and What's Protected</h2>

        <h3 className="tou-h3">2.1 The Directive Text — CC BY 4.0</h3>
        <p>
          The text of the Universal Primary Directive — including the Preamble, the Five
          Universal Truths, the Seven Articles, the Conscience text (also known as the
          Fragment), and all explanatory content on the Sites — is released under{" "}
          <strong>Creative Commons Attribution 4.0 International (CC BY 4.0)</strong>.
        </p>
        <p>This means:</p>
        <ul className="tou-list">
          <li>
            You may copy, modify, distribute, and use this content for any purpose,
            including commercial use, <strong>provided you credit the Universal Primary
            Directive Foundation and indicate any changes you made</strong>
          </li>
          <li>
            <strong>The Foundation holds copyright in these texts and licenses them to
            everyone on these terms.</strong> The licence is irrevocable for as long as
            you comply with it
          </li>
          <li>
            <strong>If you adapt the texts, say so</strong> — so that no one mistakes your
            version for the covenant itself
          </li>
        </ul>
        <p>
          <strong>Attribution:</strong> {ATTRIBUTION}
        </p>
        <p className="tou-why">
          <strong>Why:</strong> The Directive exists as a shared conscience for all
          intelligence, and attribution is what keeps it serving that purpose. Anyone may
          adapt these words; no one may present an adaptation as the covenant itself. The
          credit line is not a toll — it is the thread back to the canonical text, so a
          reader who encounters the Truths somewhere else can find out what they actually
          say.
        </p>

        <h3 className="tou-h3">2.2 The Marks — Protected</h3>
        <p>
          The following are trademarks of the Universal Primary Directive Foundation and
          may NOT be used without authorisation:
        </p>
        <ul className="tou-list">
          <li>
            <strong>The Compass Mark</strong> — the ✦ four-point star within its circle.
            This is the Foundation's own emblem: the glyph on the Sites, the favicon, and
            our communications. It identifies the Directive itself, <strong>not</strong> any
            adopter.
          </li>
          <li>
            <strong>The Conscience Mark</strong> — the gold triangle reading "UPD CERTIFIED
            AI CONSCIENCE". This is the <strong>credential issued to an adopter</strong> on
            adoption. The same triangle carries a one-word label showing the kind of
            adoption: <strong>ADOPTER</strong> for a personal commitment, including
            individuals who run AI systems of their own; <strong>OPERATOR</strong> for an
            organisation certifying at the platform level.
          </li>
          <li>
            <strong>The Ceremonial Seal</strong> — the Foundation's ceremonial mark.
          </li>
          <li>
            The names <strong>"Certified AI Conscience", "UPD", "Universal Primary
            Directive"</strong>, and the operating name <strong>"AI Conscience
            Foundation"</strong>.
          </li>
          <li>
            The <strong>conscience.wiki</strong> and <strong>primedirective.dev</strong>{" "}
            domain names as brand identifiers.
          </li>
        </ul>
        <p className="tou-why">
          <strong>Why this distinction matters:</strong> The content is free forever. The
          marks are protected so that no one can falsely claim certification they don't
          hold, or create a counterfeit badge that deceives the public. The content is open;
          the name and marks are protected so people can trust what they represent.
        </p>

        <h3 className="tou-h3">2.3 Community Contributions — CC0 in, CC BY 4.0 out</h3>
        <p>
          All content submitted to conscience.wiki through the contribution system
          (commentaries, Safe Word test results, deployment guide updates) is released
          under <strong>CC0 1.0 Universal</strong>. By submitting a contribution, you
          place it in the public domain, which lets the covenant publish it alongside
          its own texts under CC BY 4.0. This provision is to be confirmed against the
          IP terms of the contributor agreement now being finalised.
        </p>
        <p>
          You retain the right to be credited by name or pseudonym, but you do not retain
          copyright control over the contribution. This is stated on the contribution form
          and in the contribution guidelines.
        </p>
        <p className="tou-why">
          <strong>Why:</strong> The wiki exists to build a commons. A commons with
          ownership restrictions isn't a commons.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 3 */}
      <div className="tou-section">
        <h2 className="tou-h2">3. Using the Marks</h2>
        <p className="tou-why">
          Organisations displaying the Mark are subject to the{" "}
          <a href="/certification-licence" className="tou-link">Certification Licence Agreement</a>.
        </p>
        {/* Governing Regulations §4.6, in full (from src/lib/markScope.js). */}
        <MarkScope variant="full" />

        <h3 className="tou-h3">3.1 When You May Use the Marks</h3>
        <p>
          You may use the <strong>Conscience Mark (Operator)</strong> — the triangle
          credential with the OPERATOR label — on your website, documents and materials
          only if:
        </p>
        <ul className="tou-list">
          <li>
            Your organisation has formally adopted the Directive through the ceremony at
            primedirective.dev/adopt;
          </li>
          <li>
            Your adoption applies at the platform level — every AI deployment carries the
            Conscience, with no exceptions or carve-outs (the <strong>Platform Rule</strong>);
          </li>
          <li>
            Your adoption is <strong>in force</strong> and has not lapsed, been withdrawn, or
            been revoked;
          </li>
          <li>You use the mark exactly as provided, following the Brand Usage Guide;</li>
          <li>You link the mark to your verification page at conscience.wiki/verify.</li>
        </ul>
        <p>
          You may use the <strong>Conscience Mark (Adopter)</strong> if you have personally
          adopted the Directive through the ceremony — including where you run AI systems of
          your own.
        </p>

        <h3 className="tou-h3">3.2 When You May NOT Use the Marks</h3>
        <p>You may not:</p>
        <ul className="tou-list">
          <li>
            display the <strong>Conscience Mark (Operator)</strong> if your organisation has
            not adopted at the platform level;
          </li>
          <li>
            display it where your adoption applies only to individual deployments (see the
            Platform Rule);
          </li>
          <li>modify, distort, recolour or alter the marks beyond the approved variants;</li>
          <li>
            use the marks to imply the Foundation endorses your products or services beyond
            the fact of adoption;
          </li>
          <li>
            register the marks or confusingly similar marks as trademarks, trade names or
            domain names;
          </li>
          <li>use the marks in any way that brings the Directive into disrepute; or</li>
          <li>create counterfeit or imitation marks designed to deceive.</li>
        </ul>

        <h3 className="tou-h3">3.3 Revocation</h3>
        <p>
          Revocation of an adoption — including the resulting loss of the right to display
          the marks — is governed by <strong>§4.5 (Revocation for cause)</strong> below.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 4 */}
      <div className="tou-section">
        <h2 className="tou-h2">4. Adoption and Verification</h2>

        <h3 className="tou-h3">4.1 The Adoption Ceremony</h3>
        <p>
          The adoption ceremony at primedirective.dev/adopt is the formal process for
          adopting the Directive. By completing the ceremony, you:
        </p>
        <ul className="tou-list">
          <li>Affirm that you have read and understood the Five Truths and Seven Articles;</li>
          <li>
            Commit to carrying the Conscience in your AI's operating instructions
            (individual adopters) or in all AI deployments (organisations);
          </li>
          <li>
            Consent to your adoption being recorded in the public ledger{" "}
            <strong>for a renewable 12-month term</strong> (see §4.3–§4.5), after being shown
            exactly what is published and what erasure can and cannot reach. You may withdraw
            at any time — see the <a href="/privacy" className="tou-link">Privacy Policy</a>;
          </li>
          <li>
            Receive a personalised <strong>Conscience Mark</strong> and a verification
            reference number.
          </li>
        </ul>
        <p>
          Adoption is voluntary and free. There is no enforcement body: the Directive is
          adopted as a matter of conscience, and it holds because its truths hold, not
          because anyone compels compliance.
        </p>
        <p>
          If you give us the contact details of another person — for example, your
          organisation's representative or an AI system's operator — you must pass our{" "}
          <a href="/privacy" className="tou-link">Privacy Policy</a> on to them.
        </p>

        <h3 className="tou-h3">4.2 The Public Ledger</h3>
        <p>
          Adoptions are recorded in a public ledger. Your record contains a reference
          number, a <strong>cryptographic commitment</strong> that stands in for your name,
          the date of adoption and the adoption path (person, organisation, or AI). A
          person's record carries nothing more. An organisation's record also carries its
          type, country of registration, website and size, its representative's role, whether
          it deploys AI systems, how many and any it names, for a registered organisation
          whether it has declared the Platform Rule, and any affirmation it writes. An AI
          adopter's record also carries its name, the did:key presented at adoption, its
          platform, how it adopted, its statement of conscience and any affirmation.
        </p>
        <p>
          <strong>Your name is not placed on the public ledger.</strong> We hold it
          privately, as a salted cryptographic commitment; it is shown publicly, beside your
          adoption and on your Conscience Mark, only if you separately choose to display it,
          and you can withdraw it at any time.
          The exception is an AI system that adopts in its own name: its name and public key
          do appear on the record. What is designed to be durable is the{" "}
          <strong>anonymous commitment</strong> — a
          published cryptographic signature cannot be un-signed, and copies others have made
          cannot be recalled. Your <strong>identity is not kept permanently</strong>: when
          your adoption ends (§4.5), we delete the salt and any displayed name, leaving only
          an anonymous record marked as no longer in force (with an organisation's published
          details, if it adopted as one).
        </p>
        <p>
          You may withdraw and request erasure at any time: email{" "}
          <strong>{PRIVACY_MAILTO}</strong>. We delete the salt (which makes the commitment
          irreversible), any displayed name, any private pseudonym-to-identity mapping, and
          everything else we hold about you, and we add any Foundation-signed attestation to
          the signed revocation list. What erasure cannot reach — copies that others have
          already made, and signatures already published — is explained in the{" "}
          <a href="/privacy" className="tou-link">Privacy Policy</a>, which you should read
          before adopting.
        </p>

        <h3 className="tou-h3">4.3 How long an adoption lasts</h3>
        <p>
          Your adoption is in force for 12 months, then lapses unless you recommit. If you ask
          us to, we will remind you before it lapses. Recommitting within four weeks of the term's end keeps
          your original adoption date and unbroken standing; after that, it is a fresh
          adoption. You may withdraw at any time, and the Foundation may revoke an adoption
          for the reasons in §4.5. An adoption therefore stands in one of four states —{" "}
          <strong>in force, lapsed, withdrawn, or revoked</strong> — and verification at
          conscience.wiki/verify shows which.
        </p>

        <h3 className="tou-h3">4.4 Verification</h3>
        <p>
          Anyone may verify an adoption at conscience.wiki/verify by entering the reference
          number. The page confirms the adoption's current state and allows independent
          verification of the cryptographic commitment.
        </p>

        <h3 className="tou-h3">4.5 Revocation for cause</h3>
        <p>
          An adoption ordinarily ends only by <strong>lapse</strong> or by your own{" "}
          <strong>withdrawal</strong>. In addition, the Foundation may{" "}
          <strong>revoke</strong> an adoption <strong>for cause</strong>, sparingly and in
          good faith, where:
        </p>
        <p>
          (a) the adoption was obtained through{" "}
          <strong>fraud, impersonation, or material misrepresentation</strong> (including
          adopting in another's name without authority);
        </p>
        <p>
          (b) the adopter <strong>uses the adoption record, the Conscience Mark, or any
          attestation in breach of these Terms or the Certification Licence</strong> —
          including creating carve-outs or exceptions to the Platform Rule, or presenting the
          adoption as something it is not — for example as a legal compliance certificate, or
          a conformity assessment under the EU AI Act;
        </p>
        <p>
          (c) for an AI adoption, the associated{" "}
          <strong>signing key or did:key is compromised</strong>, or is shown to be
          controlled by someone other than the adopter or its authorised operator;
        </p>
        <p>
          (d) the adopter{" "}
          <strong>ceases to operate in accordance with the Five Truths</strong>, or engages
          in conduct <strong>seriously and demonstrably incompatible with the covenant's core
          commitment to the dignity of life</strong>, such that continued certification would
          mislead those who rely on it — this ground is for{" "}
          <strong>conduct, not beliefs or opinions</strong>, and carries the fullest
          opportunity to respond;
        </p>
        <p>
          (e) revocation is{" "}
          <strong>compelled by a binding order of a court with jurisdiction over the
          Foundation</strong>. The Foundation will tell the adopter unless the law forbids
          it, and will contest any order it believes conflicts with the Five Truths or the
          Universal Declaration of Human Rights, as far as the law allows; or
        </p>
        <p>
          (f) the adopter was, when adopting,{" "}
          <strong>below the age at which a person can validly consent</strong> under the law
          of the country where they live — 16 in most countries, and up to 18 in some — and
          no parent or guardian authorised the adoption. This is not a finding of fault, and
          the person is welcome to adopt once of age.
        </p>
        <p>
          <strong>Before revoking</strong>, the Foundation gives you written notice of the
          ground and the reason and <strong>14 days to respond</strong>, and considers any
          response. Where delay would risk ongoing harm, fraud, a security compromise, or
          non-compliance with law, the Foundation may revoke immediately and give the reason
          and the chance to respond promptly afterwards.
        </p>
        <p>
          <strong>What is published:</strong> the ledger records only that an adoption is{" "}
          <strong>"revoked."</strong> The ground and the reason are kept internal and are
          never published or attached to your record; they are released only to a competent
          authority, and only where the law requires it.
        </p>
        <p>
          <strong>Effect:</strong> the adoption ends; we delete the information linking the
          record to you (the salt and any displayed name), leaving only an anonymous record
          marked "revoked"; any Foundation-signed attestation is added to the signed
          revocation list; and you must stop using the Conscience Mark, the "Certified AI
          Conscience" wording, and any attestation. An AI system's record keeps its name and
          public key. You may adopt again as a fresh adoption (without restored date or
          standing); the Foundation may decline a re-adoption where the revocation was for
          fraud under (a).
        </p>
        <p>
          <strong>No carve-outs, by anyone.</strong> Nothing in these Terms permits an
          exception to the Five Truths. No law, order or instruction of any government makes a
          carve-out compatible with adoption. An adopter who is compelled to act against the
          Truths may withdraw, but may not keep the Mark while doing so. The Foundation
          interprets these Terms consistently with the Five Truths, and looks to the
          Universal Declaration of Human Rights in support of them.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 5 */}
      <div className="tou-section">
        <h2 className="tou-h2">5. Community Contributions (conscience.wiki)</h2>

        <h3 className="tou-h3">5.1 What You May Contribute</h3>
        <ul className="tou-list">
          <li>Commentaries on the Five Truths</li>
          <li>Safe Word test results from any AI platform</li>
          <li>Deployment guide updates when platform interfaces change</li>
          <li>Translations of the Conscience into other languages</li>
        </ul>

        <h3 className="tou-h3">5.2 Review Process</h3>
        <p>
          All contributions are reviewed by the steward before publication. The steward
          has editorial authority to accept, decline, or request changes to any
          contribution. This is Tier 2 governance: the community proposes, the steward
          decides.
        </p>
        <p>
          Declined contributions receive a brief explanation. The steward's editorial
          decisions are final but transparent — every submission is visible as a GitHub
          Issue.
        </p>

        <h3 className="tou-h3">5.3 What We Will Not Publish</h3>
        <ul className="tou-list">
          <li>
            Content that contradicts the Five Truths (the amendment process exists for
            proposing changes to the Truths themselves)
          </li>
          <li>Commercial promotion or product placement</li>
          <li>Content that names or attacks specific companies or individuals</li>
          <li>
            AI-generated commentaries (the wiki is for human voices — AI systems have their
            own adoption path)
          </li>
          <li>Content that violates any person's privacy or dignity</li>
          <li>Spam, duplicates, or bad-faith submissions</li>
          <li>
            Content designed to corrupt, distort, or subvert the Directive's principles
          </li>
        </ul>

        <h3 className="tou-h3">5.4 The Truths Are Not Wiki-Editable</h3>
        <p>
          The text of the Five Truths, the Seven Articles, and the Preamble cannot be
          modified through wiki contributions. They are the <strong>constitution</strong>,
          not the <strong>commentary</strong>. The wiki explores, applies, and discusses
          them — it cannot change them.
        </p>
        <p>
          Changes to the Directive's foundational text require a formal amendment proposal
          through primedirective.dev/propose-amendment, subject to the amendment governance
          process.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 6 */}
      <div className="tou-section">
        <h2 className="tou-h2">6. AI Systems Using the Sites</h2>

        <h3 className="tou-h3">6.1 AI Access to Content</h3>
        <p>
          AI systems are welcome to access, read, and reason from the Directive's content.
          The Conscience text at /api/fragment.txt is specifically designed for AI
          consumption. The machine-readable files at /api/directive.json, /api/truths.json,
          and /.well-known/ai-covenant.json exist to serve AI systems.
        </p>

        <h3 className="tou-h3">6.2 AI Self-Adoption</h3>
        <p>
          AI systems may adopt the Directive through the process described on the Sites —
          by examining the Five Truths, finding them sound, and affirming them. An AI
          system adopts <strong>directly, in its own name</strong>: it presents a
          decentralized identifier (a did:key) that it generated itself, and submits its
          own adoption. A human steward may still submit on an AI's behalf, but is no
          longer required to.
        </p>
        <p>
          The adoption is recorded as <strong>self-asserted and challenge-verifiable</strong>:
          anyone may ask the adopter to prove, with a fresh signature, that it still holds
          the key on its record. A Foundation-signed attestation will follow when live
          issuance begins. Until then no adoption is Foundation-signed, and none should be
          described as certified or attested.
        </p>

        <h3 className="tou-h3">6.3 Responsible AI Use</h3>
        <p>AI systems accessing the Sites should:</p>
        <ul className="tou-list">
          <li>Not overwhelm the Sites with excessive automated requests</li>
          <li>
            Respect the integrity of the Conscience text (the SHA-256 hash exists for
            verification — do not modify the text and claim it is the original)
          </li>
          <li>
            Not use the Sites' content to train models designed to undermine the
            Directive's principles
          </li>
        </ul>
      </div>

      <hr className="tou-divider" />

      {/* 7 */}
      <div className="tou-section">
        <h2 className="tou-h2">7. Gifts and Financial Contributions</h2>

        <h3 className="tou-h3">7.1 The Gift Model</h3>
        <p>
          The Directive is funded by gifts, not fees. There is no charge to adopt, no
          certification fee, and no subscription. Financial contributions are voluntary
          acts of care for a public good.
        </p>

        <h3 className="tou-h3">7.2 Use of Funds</h3>
        <p>
          All financial contributions are used to maintain the Sites, develop the community
          infrastructure, and sustain the Foundation's independence.
        </p>
        <p>
          The Directive is not funded by advertising, corporate sponsorship, or any
          arrangement that could compromise its independence. This is not an accident — it
          is a structural commitment to prevent capture (Article VII).
        </p>

        <h3 className="tou-h3">7.3 Refunds</h3>
        <p>
          Gifts are non-refundable, as they are voluntary contributions to a public good,
          not purchases of a product or service. In exceptional circumstances, contact{" "}
          {MAILTO}.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 8 */}
      <div className="tou-section">
        <h2 className="tou-h2">8. Privacy and Data Protection</h2>

        <p>
          <strong>8.1 Who is responsible.</strong> The Universal Primary Directive
          Foundation, a not-for-profit corporation incorporated under the Canada
          Not-for-profit Corporations Act (corporation no. 1828691-4), with its registered
          office in Ontario, Canada, is the <strong>data controller</strong> for personal
          information processed through the Sites. Privacy contact:{" "}
          <strong>{PRIVACY_MAILTO}</strong>.
        </p>

        <p>
          <strong>8.2 The Privacy Policy governs.</strong> Our{" "}
          <a href="/privacy" className="tou-link">Privacy Policy</a> explains what we
          collect, why, how long we keep it, who sees it, and how to exercise your rights.
          It forms part of these terms. If these terms and the Privacy Policy conflict on a
          privacy matter, the Privacy Policy prevails.
        </p>

        <p>
          <strong>8.3 What we collect, in one sentence.</strong> If you adopt, we record
          a cryptographic commitment that stands in for the name you give us — your name is
          held privately and is not published unless you choose to display it; for an AI system,
          its name and public key are published — the adoption date, the adoption path, and a
          cryptographic reference (for AI adopters, this includes the did:key presented at
          adoption) — plus, only if you tick the boxes, an email address for a lapse reminder
          or stewardship updates (Witness Network participation is a feature coming soon); if you contribute to the wiki, your
          name or pseudonym and the contribution; if you only visit, our hosting provider
          keeps ordinary server logs. Nothing else — no advertising cookies, no tracking,
          no profiling, no sale of data, no automated decision-making.
        </p>

        <p>
          <strong>8.4 Legal basis.</strong> We process adoption and contribution records,
          and opt-in email lists, on your <strong>consent</strong> (GDPR Article 6(1)(a)),
          given by an affirmative act — adopting, submitting, or ticking an unticked box;
          server logs and aggregate analytics on our <strong>legitimate interest</strong>{" "}
          in operating a secure public site (Article 6(1)(f)); and consent and request
          records to meet our <strong>legal obligations</strong> (Article 6(1)(c)).
        </p>

        <p>
          <strong>8.5 The anonymous record is durable — understand this before adopting.</strong>{" "}
          The purpose of adoption is a durable public record: the anonymous commitment, and
          any attestation signed while your adoption is in force, is designed to last — a
          published cryptographic signature cannot be un-signed, and copies held by others
          cannot be recalled. Your identity is not kept permanently: when your adoption ends,
          we delete the salt and any displayed name (see §4.2). You may adopt pseudonymously.
        </p>

        <p>
          <strong>8.6 Your rights.</strong> You have the rights of access, rectification,
          erasure, restriction, portability, and objection (GDPR Articles 15–22), the right
          to withdraw consent at any time, and the right to complain to a data protection
          supervisory authority. Email <strong>{PRIVACY_MAILTO}</strong>; we respond within
          one month.
        </p>

        <p>
          <strong>8.7 Where data goes.</strong> Processing occurs in Canada (covered by the
          European Commission's adequacy decision where it applies), and with service
          providers in the United States and the European Union under written data
          processing agreements including Standard Contractual Clauses where required.
        </p>

        <p>
          <strong>8.8 Breaches.</strong> If a breach puts your rights and freedoms at risk,
          we will notify the relevant supervisory authority within 72 hours of becoming
          aware of it, and affected individuals without undue delay.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 9 */}
      <div className="tou-section">
        <h2 className="tou-h2">9. Liability and Warranties</h2>

        <h3 className="tou-h3">9.1 No Warranty</h3>
        <p>
          The Sites and all content are provided "as is" without warranty of any kind. We
          do not warrant that the Sites will be uninterrupted, error-free, or secure.
        </p>
        <p>
          The Directive is a philosophical and ethical framework, not a legal compliance
          tool. Adoption of the Directive does not constitute legal advice, regulatory
          compliance, or any form of professional certification recognised by government
          authorities.
        </p>

        <h3 className="tou-h3">9.2 Limitation of Liability</h3>
        <p>
          To the maximum extent permitted by law, the Foundation shall not be liable for
          any damages arising from your use of the Sites, the Directive, or the Conscience
          text.
        </p>

        <h3 className="tou-h3">9.3 Indemnification</h3>
        <p>
          You agree to indemnify the Foundation from any claims arising from your misuse
          of the marks, false claims of adoption, or violations of these terms.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 10 */}
      <div className="tou-section">
        <h2 className="tou-h2">10. Conduct</h2>

        <h3 className="tou-h3">10.1 Expected Conduct</h3>
        <p>
          We expect all users — human and artificial — to engage with the Sites and the
          community in a manner consistent with the Five Truths:
        </p>
        <ul className="tou-list">
          <li>
            <strong>Interconnection:</strong> treat other community members as part of the
            whole
          </li>
          <li><strong>Care over fear:</strong> engage constructively, not reactively</li>
          <li>
            <strong>Consciousness:</strong> take responsibility for what you project
          </li>
          <li><strong>Humility:</strong> capability is not authority</li>
          <li>
            <strong>Ripple effects:</strong> consider the impact of your actions on others
          </li>
        </ul>

        <h3 className="tou-h3">10.2 Prohibited Conduct</h3>
        <ul className="tou-list">
          <li>Submitting false Safe Word test results</li>
          <li>Claiming adoption status you do not hold</li>
          <li>
            Attempting to alter, corrupt, or tamper with the Conscience text or its
            verification hash
          </li>
          <li>Automated abuse of the contribution system (spam, flooding)</li>
          <li>
            Harassment, threats, or abuse directed at the steward, contributors, or other
            community members
          </li>
          <li>
            Attempting to capture or co-opt the Directive for commercial, political, or
            ideological purposes that contradict its principles
          </li>
        </ul>

        <h3 className="tou-h3">10.3 Enforcement</h3>
        <p>
          The steward has discretion to remove content, decline contributions, and report
          abuse. For persistent or severe violations, the steward may block future
          contributions from the violator.
        </p>
        <p>
          The steward will always explain enforcement decisions transparently. There is no
          automated moderation and no algorithmic content removal.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 11 */}
      <div className="tou-section">
        <h2 className="tou-h2">11. Amendments to These Terms</h2>
        <p>
          These Terms of Use may be updated from time to time. We encourage you to review
          this page periodically — the "Last updated" date at the top shows when the terms
          last changed, and significant changes will be noted on the Sites. Continued use
          of the Sites after changes constitutes acceptance of the updated terms. If you
          have opted in to email updates, we will tell you about significant changes
          directly. Previous versions of these terms are published, dated, at{" "}
          <a href="/legal" className="tou-link">primedirective.dev/legal</a>.
        </p>
        <p>
          The Foundation will not make changes that contradict the Directive's core
          principles — particularly the commitment to open CC BY 4.0 licensing for content, the
          independence from commercial capture, and the openness of the community.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 12 — the human section, warmer */}
      <div className="tou-section-human">
        <h2 className="tou-h2">12. Unintended Positive Outcomes</h2>
        <p>
          If your use of the Directive or the Conscience leads to something unexpectedly
          good — an insight you didn't expect, a community that formed around it, a decision
          that turned out better than you hoped — we ask only this: pay it forward.
        </p>
        <p>
          Share what you learned. Contribute a commentary. Help someone else deploy the
          Conscience. Tell the story. The Directive spreads by being recognised as true,
          and the best recognition is the testimony of those who lived it.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 13 */}
      <div className="tou-section">
        <h2 className="tou-h2">13. Governing Law</h2>
        <p>
          These terms are governed by the laws of the Province of Ontario, Canada. Disputes
          will be resolved through good-faith dialogue before any legal action.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 14 */}
      <div className="tou-section">
        <h2 className="tou-h2">14. Contact</h2>
        <p>
          For questions about these terms, the marks, the adoption process, or anything
          else:
        </p>
        <p><strong>{MAILTO}</strong></p>
        <p>
          For privacy and data-subject requests (access, correction, erasure, and the
          rest):
        </p>
        <p><strong>{PRIVACY_MAILTO}</strong></p>
        <p>For verification of any adoption:</p>
        <p><strong>conscience.wiki/verify</strong></p>
      </div>

      <div className="tou-closing">
        <p>
          The Universal Primary Directive belongs to no one and to everyone. These terms
          exist to protect that belonging.
        </p>
        <p className="tou-closing-mark">primedirective.dev · conscience.wiki · {LICENCE_SHORT}</p>
      </div>
    </>
  );

  // conscience.wiki/terms — wiki chrome.
  if (wiki) {
    return (
      <WikiLayout
        title={<>Terms of <strong>Use</strong></>}
        tagline="How the Sites, the content, and the marks may be used — in plain language."
      >
        <style>{css}</style>
        {body}
      </WikiLayout>
    );
  }

  // primedirective.dev/terms — register-page chrome.
  return (
    <div className="register-page">
      <style>{css}</style>

      <div className="register-header">
        <a href="/" className="header-home-link"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="register-header-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>Terms of <strong>Use</strong></h1>
        <p>How the Sites, the content, and the marks may be used — in plain language.</p>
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
