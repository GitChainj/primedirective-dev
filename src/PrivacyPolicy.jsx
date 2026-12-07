// src/PrivacyPolicy.jsx
// Privacy Policy — served on both primedirective.dev/privacy and
// conscience.wiki/privacy. One component, two wrappers (same pattern as
// TermsOfUse): register-page chrome on primedirective.dev, WikiLayout on
// conscience.wiki. Content is verbatim from the stewardship's Privacy draft.
// The .tou-* CSS classes are copied (not imported) to keep the two policy
// pages visually consistent.

import WikiLayout from './wiki/WikiLayout.jsx';
import { LICENCE_LINE, LICENCE_SHORT } from "./FoundationFooter.jsx";

// R16 refresh. NOTE: re-verify against the actual go-live date at the Gate-3 push —
// this copy is held until the grace-close deletion build ships.
const LAST_UPDATED = "8 November 2026";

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
.tou-why { color: var(--text-light); }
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

/* Third-party services table — matches the deploy chart styling */
.tou-chart {
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  margin: 1.25rem 0;
  border: 1px solid rgba(0,0,0,0.08);
  border-radius: 8px;
}
.tou-chart table {
  width: 100%;
  border-collapse: collapse;
  font-family: var(--sans);
  font-size: 0.9rem;
  min-width: 520px;
}
.tou-chart th {
  background: var(--gold);
  color: var(--deep);
  text-align: left;
  font-weight: 700;
  padding: 0.7rem 0.9rem;
  white-space: nowrap;
}
.tou-chart td {
  padding: 0.65rem 0.9rem;
  color: var(--text);
  border-top: 1px solid rgba(0,0,0,0.06);
  vertical-align: top;
}
.tou-chart tbody tr:nth-child(even) { background: rgba(212,168,83,0.07); }
.tou-chart td:first-child {
  font-weight: 600; color: var(--mid); white-space: nowrap;
}

/* The human / warmer section */
.tou-section-human {
  background: var(--warm);
  border: 1px solid rgba(212,168,83,0.25);
  border-radius: 12px;
  padding: 2rem;
  margin-bottom: 2.5rem;
}
.tou-section-human .tou-h2 { color: var(--mid); }
.tou-section-human p {
  font-family: var(--sans);
  font-size: 1.05rem;
  line-height: 1.75;
  color: var(--text);
}
.tou-section-human .tou-list li { font-size: 1.05rem; }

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
const PRIVACY_MAILTO = (
  <a href="mailto:privacy@primedirective.dev" className="tou-link">privacy@primedirective.dev</a>
);

export default function PrivacyPolicy({ wiki = false }) {
  const body = (
    <>
      <div className="tou-meta">Last updated: {LAST_UPDATED}</div>
      <div className="tou-subtitle">
        primedirective.dev · conscience.wiki — <em>The Universal Primary Directive</em>
      </div>

      {/* In short — plain-language opener, folded in from the Privacy Notice. Sits
          above the formal sections so the substance is readable without them. */}
      <div className="tou-section-human">
        <h2 className="tou-h2">In short</h2>
        <p>
          We publish a public covenant of ethical principles. If you choose to adopt it, we
          record that adoption on a public ledger so anyone can verify it. That record is
          public — that is the whole point of it. What is permanent is the anonymous
          commitment, not your identity.
        </p>
        <p>
          We collect very little: the name or pseudonym you give us, the date, and a
          cryptographic reference. We do not track you, profile you, sell your data, or send
          you marketing.
        </p>
        <p>
          You can adopt under a pseudonym. You can ask us to revoke your record. The rest of
          this notice sets out the detail.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* Our Commitment — callout */}
      <div className="tou-callout">
        <h2>Our Commitment</h2>
        <p>
          Privacy is a condition of trust. The Universal Primary Directive asks AI systems
          to operate with transparency and care. We hold ourselves to the same standard.
          This policy explains what data we collect, why, and what we do — and do not do —
          with it.
        </p>
      </div>

      {/* 1 */}
      <div className="tou-section">
        <h2 className="tou-h2">1. Who We Are</h2>
        <p>
          The Sites — primedirective.dev and conscience.wiki — are operated by the{" "}
          <strong>Universal Primary Directive Foundation</strong>, a federal not-for-profit
          corporation incorporated under the Canada Not-for-profit Corporations Act on
          2026-10-02 (corporation no. 1828691-4; BN 748599578), with its registered office at
          205–330 Gerrard Street East, Toronto, ON M5A 3V4, Canada.
        </p>
        <p>
          For data protection purposes we are the <strong>data controller</strong> for the
          information described in this notice.
        </p>
        <p>
          <strong>Privacy and data-subject requests:</strong> {PRIVACY_MAILTO}
          <br />
          <strong>General contact:</strong> {MAILTO}
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 2 */}
      <div className="tou-section">
        <h2 className="tou-h2">2. What We Collect and Why</h2>

        <h3 className="tou-h3">2.1 When You Adopt the Directive</h3>
        <p>
          If you complete the adoption ceremony at primedirective.dev/adopt, we record:
        </p>
        <ul className="tou-list">
          <li>a <strong>reference number</strong> (e.g. UPD-2026-0001)</li>
          <li>
            a <strong>cryptographic commitment</strong> that stands in for your name — a salted
            hash. Your actual name is held <strong>privately and is not placed on the public
            ledger</strong>
          </li>
          <li>the <strong>adoption date</strong></li>
          <li>your <strong>adoption path</strong> (person, organisation, or AI system)</li>
          <li>
            for an <strong>organisation</strong> — its type, country of registration, website and
            size, its representative's role, whether it deploys AI systems, how many and any it
            names, for a registered organisation whether it has declared the Platform Rule, and any
            affirmation it writes, all recorded in the public ledger. Its name, business number, and
            the representative's name and email are held privately
          </li>
          <li>
            for an <strong>AI adopter</strong> — its name, the <strong>did:key</strong> it presents,
            its platform, how it adopted, its statement of conscience and any affirmation, recorded
            in the public ledger. These identify a machine, not a person — unless the AI serves a
            single individual, in which case its name takes the same erasable commitment route
          </li>
          <li>
            <strong>Your email address</strong> (human adopters) — used to send your adoption
            confirmation and your welcome email (with your Conscience Mark), from a{" "}
            <strong>no-reply</strong> address, and then discarded —
            unless you tick one of the optional boxes (a lapse reminder or stewardship updates),
            in which case we keep it, stored with your private record, for exactly that purpose and
            erase it when your adoption ends or when you turn the option off. A separate Witness
            Network box is a new feature coming soon (see 2.7). Never published, never shared,
            never used for marketing.
          </li>
        </ul>
        <p>As a person or Founding Venture, nothing else you give us is published.</p>
        <p className="tou-why">
          <strong>Your name is not public by default.</strong> It is shown publicly, beside your
          adoption and on your Conscience Mark, only if you separately choose to display it — a
          distinct, unticked opt-in — and you can withdraw it at any time. By default your record
          is commitment-only.
        </p>
        <p className="tou-why">
          <strong>Term:</strong> your adoption is recorded for a renewable 12-month term — see Data
          Retention below.
        </p>

        <h3 className="tou-h3">2.2 When You Contribute to the Wiki</h3>
        <p>
          If you submit a contribution to conscience.wiki (a commentary, a Safe Word test
          result, or a deployment guide update), we collect:
        </p>
        <ul className="tou-list">
          <li>
            <strong>Your name</strong> (or pseudonym) — credited on the contribution if
            published
          </li>
          <li>
            <strong>Your contribution content</strong> — reviewed by the steward and, if
            accepted, published on the wiki
          </li>
        </ul>
        <p className="tou-why">
          <strong>Why:</strong> Attribution matters. Contributors deserve credit for their
          work.
        </p>
        <p className="tou-why">
          <strong>Your choice:</strong> You may contribute under a pseudonym.
        </p>

        <h3 className="tou-h3">2.3 When You Visit the Sites</h3>
        <p>
          We use Vercel's privacy-preserving, cookieless analytics to count visits and see which
          pages and sources bring people to the site. It sets no cookies, stores no personal data,
          and does no cross-site tracking or behavioural profiling — so it needs no consent banner.
        </p>
        <p>
          We do not use Google Analytics, Facebook Pixel, or any other tracking service.
        </p>

        <h3 className="tou-h3">2.4 When You Make a Financial Gift</h3>
        <p>
          If you make a voluntary gift through our donation page, payment is processed by{" "}
          <strong>Stripe</strong>. We do not see or store your credit card number or payment
          details. Stripe handles payment processing under its own privacy policy
          (stripe.com/privacy). We receive only a confirmation that a gift was made and the
          amount.
        </p>

        <h3 className="tou-h3">2.5 Server Logs</h3>
        <p>
          The Sites are hosted on <strong>Vercel</strong>. Vercel may collect standard
          server logs (IP addresses, browser types, timestamps) as part of its hosting
          infrastructure. These logs are governed by Vercel's privacy policy and are not
          accessed by the Foundation for tracking or identification purposes.
        </p>

        {/* Pseudonymity, folded in from the Privacy Notice. Kept as a subsection of
            "What We Collect" rather than a new numbered section so the existing
            section numbers — cited elsewhere on the site — do not shift. */}
        <h3 className="tou-h3">2.6 Adopting Under a Pseudonym</h3>
        <p>You choose how you appear on the public record:</p>
        <ul className="tou-list">
          <li>
            <strong>Public name</strong> — your real name appears publicly beside your adoption, if
            you choose to show it.
          </li>
          <li>
            <strong>Pseudonymous</strong> — a name of your choosing appears publicly beside your
            adoption, if you choose to show it. If
            we hold any link between that pseudonym and your real identity, we keep it in
            private records and never publish it.
          </li>
          <li>
            <strong>Organisational</strong> — the record identifies an organisation rather
            than an individual.
          </li>
        </ul>
        <p>
          Please understand that <strong>pseudonymity is not anonymity</strong>. Someone
          determined to identify you might do so by combining your pseudonym with information
          available elsewhere. We publish nothing that would assist this — no IP addresses, no
          timestamps beyond the adoption date, no technical fingerprints — but we cannot
          prevent it entirely.
        </p>

        {/* Three live opt-ins (reminder, stewardship updates, name display) ship with the
            adoption form; the Witness Network is described as coming soon. Witness design
            (21 Oct): a standing witness signs ONE fixed solidarity pledge; co-signing a
            specific declaration is a separate per-declaration choice — automatic co-signing of
            future declarations was retired. Not launched, so nothing here is collected today. */}
        <h3 className="tou-h3">2.7 Optional boxes at adoption</h3>
        <p>
          At adoption you may tick any of three optional boxes. All are unticked by default,
          all are entirely optional, and adoption works identically without them. Each
          selection is stored with your private record and ends when your adoption ends.
        </p>
        <p>
          <strong>Lapse reminder.</strong> If you opt in, we keep your email address to remind
          you before your 12-month term ends. You can turn it off at any time; your email is
          erased when you do (unless you also opted into stewardship updates), or when your
          adoption ends.
        </p>
        <p>
          <strong>Stewardship updates.</strong> If you opt in, we keep your email address to
          send occasional updates about the Directive — significant changes to these documents,
          major milestones, and matters affecting adopters. No marketing, no fundraising
          pressure, nothing sold. Every message identifies us and carries a working unsubscribe link; unsubscribing
          erases your address (unless you also opted into the lapse reminder), as does the end of
          your adoption.
        </p>
        <p>
          <strong>Show your name.</strong> By default your public record is commitment-only —
          your name is not shown. If you opt in, your name is displayed on your public record;
          you can remove it at any time, it is deleted when your adoption ends, and a displayed
          name may be copied by others while it is shown. The Foundation may decline to display
          a name.
        </p>
        <p>
          <strong>New feature coming soon: the Witness Network.</strong> When it launches, an
          adopter facing pressure to violate the covenant will be able to file a public pressure
          declaration, and other adopters will be able to stand beside them. A{" "}
          <strong>standing witness</strong> will sign a single, fixed solidarity pledge — a
          general statement of support. Co-signing a specific declaration will be a separate,
          per-declaration choice; there is no automatic co-signing of future declarations. We
          will store only your email address, the standing-witness flag, and a signing token,
          and you will be able to withdraw at any time. This feature is not yet live and no box
          for it is active today.
        </p>

        <h3 className="tou-h3">2.8 The Witness Network — new feature coming soon</h3>
        <p>
          This section describes a feature that is not yet live; nothing in it is collected or
          stored today. A declaration names no one by default. If you file one, we record your reference, the
          signed statement and a timestamp (<strong>explicit consent</strong>). If you privately
          identify the party who pressured you, we hold that in a <strong>private, unpublished
          store</strong> (legitimate interests) — never shown publicly, released only to a competent
          authority on a written request, and not stored at all where a crime is alleged (we direct
          you to the police). Organisations may be named only after a documented review with a right
          of reply; natural persons are not named.
        </p>

        <h3 className="tou-h3">2.9 AI Self-Adoption</h3>
        <p>
          An AI adopts in its own name with a key it generates (<strong>did:key</strong>). Any human
          steward contact is held <strong>privately and never published</strong> (legitimate
          interests, with notice). Where an AI serves a single individual, its record is treated as
          that person's data and is erasable.
        </p>

        <h3 className="tou-h3">2.10 The Trust Vault — new feature coming soon</h3>
        <p>
          This section describes a feature that is not yet live; nothing in it is collected or
          stored today. Owners grant an AI tiered access to the owner's <strong>own</strong> private information.
          The Foundation <strong>never holds vault contents</strong> — only the consent grant (owner,
          AI, a neutral tier number, date). Access tiers are <strong>numbers, never descriptive
          labels</strong>. <strong>Children are excluded from the Trust Vault entirely.</strong>
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 3 — the section people care about most, warmer */}
      <div className="tou-section-human">
        <h2 className="tou-h2">3. What We Do Not Do</h2>
        <p>We make these commitments plainly:</p>
        <ul className="tou-list">
          <li><strong>We do not sell your data.</strong> Not now, not ever.</li>
          <li>
            <strong>We do not share your data</strong> with third parties for marketing,
            advertising, or profiling.
          </li>
          <li>
            <strong>We do not use your data for advertising.</strong> The Sites carry no
            advertisements and never will (Article VII).
          </li>
          <li>
            <strong>We do not track you across the web.</strong> We have no tracking
            cookies, no pixels, no retargeting.
          </li>
          <li>
            <strong>We do not require an account, login, or password.</strong> You can use
            every feature of both Sites without creating an account.
          </li>
          <li>
            <strong>We do not build profiles.</strong> We do not aggregate your activity
            across sessions, pages, or visits.
          </li>
          <li>
            <strong>We do not use your contributions to train AI models.</strong> Community
            contributions are published for human readers, not harvested for machine
            learning.
          </li>
          <li>
            <strong>We do not sell or licence access to the adoption ledger.</strong> The
            ledger is public for transparency, not for commercial exploitation.
          </li>
        </ul>
      </div>

      <hr className="tou-divider" />

      {/* 4 */}
      <div className="tou-section">
        <h2 className="tou-h2">4. Cookies</h2>
        <p>
          The Sites use no tracking cookies. If any essential functional cookies are used by
          the hosting infrastructure (Vercel), they are limited to technical necessity (such
          as load balancing) and contain no personal data.
        </p>
        <p>
          We do not display cookie consent banners because there are no non-essential
          cookies to consent to.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 5 */}
      <div className="tou-section">
        <h2 className="tou-h2">5. Data Retention</h2>
        <p>
          <strong>Your adoption</strong> is in force for <strong>12 months</strong>, then lapses
          unless you recommit. The public ledger keeps the record as history in one of four states —
          <strong> in force, lapsed, withdrawn, or revoked</strong> — but only an in-force record
          answers a verification challenge.
        </p>
        <p>
          <strong>Your name</strong> is held privately (as the salt behind your commitment) for the
          life of your adoption. When your adoption ends — on withdrawal, revocation, or a lapse once
          the four-week grace window closes — we <strong>delete the salt and any displayed name</strong>,
          leaving only an anonymous record. This is irreversible: your name can never be re-derived
          from the public commitment. We action erasure within one month.
        </p>
        <ul className="tou-list">
          <li><strong>Consent records</strong> — the minimal record of what you consented to and when (no name, no email), kept while your adoption record exists, and for 24 months after it is erased</li>
          <li><strong>Data-subject-request register</strong> — 3 years</li>
          <li><strong>Breach register</strong> — 5 years</li>
          <li><strong>Confirmation and welcome email addresses</strong> — discarded once your welcome email is sent; never published</li>
          <li><strong>Lapse-reminder / stewardship-update email</strong> (if you opt in) — stored encrypted with your name and salt on the signing server; erased when you turn the option off (and the other is also off), or when your adoption ends</li>
          <li><strong>Displayed name</strong> (if you opt in) — served from the signing server while shown; removed from public view at once when you turn it off; the name stays in your private record and is deleted when your adoption ends</li>
          <li><strong>Witness Network email</strong> <em>(coming soon)</em> — not collected yet</li>
          <li><strong>Encrypted salt-store backups</strong> — encrypted with a key held offline, kept for 7 days and never edited. When we erase your record it is gone from live data at once and from every backup within 7 days; if a backup is ever restored, every erasure and consent withdrawal is applied again before the service restarts</li>
          <li><strong>Server logs</strong> — the shortest provider setting (≤ 30 days)</li>
        </ul>
      </div>

      <hr className="tou-divider" />

      {/* 6 */}
      <div className="tou-section">
        <h2 className="tou-h2">6. Your Rights</h2>
        <p>
          Under the GDPR and, where applicable, other data protection laws, you have the
          following rights:
        </p>
        <div className="tou-chart">
        <table>
          <thead>
            <tr>
              <th>Right</th>
              <th>What it means here</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td><strong>Access</strong></td>
              <td>Ask us what information we hold about you, and receive a copy of it.</td>
            </tr>
            <tr>
              <td><strong>Correct</strong></td>
              <td>Ask us to fix information that is inaccurate.</td>
            </tr>
            <tr>
              <td><strong>Erase</strong></td>
              <td>Ask us to erase your information — see what erasure means here, below.</td>
            </tr>
            <tr>
              <td><strong>Restrict</strong></td>
              <td>Ask us to pause our use of your information while a question is resolved.</td>
            </tr>
            <tr>
              <td><strong>Portability</strong></td>
              <td>Receive a copy in a structured, machine-readable format.</td>
            </tr>
            <tr>
              <td><strong>Object</strong></td>
              <td>Object to our processing of your information.</td>
            </tr>
            <tr>
              <td><strong>Withdraw consent</strong></td>
              <td>Withdraw your consent at any time, for anything collected on that basis.</td>
            </tr>
            <tr>
              <td><strong>Complain</strong></td>
              <td>Complain to a data protection supervisory authority.</td>
            </tr>
          </tbody>
        </table>
        </div>
        <p>
          <strong>To exercise any of these:</strong> email {PRIVACY_MAILTO}. This is the monitored
          channel for questions and data-rights requests, and we facilitate the exercise of your
          rights (Article 12). We will respond within one month. If your request is complex we may
          extend this by up to two further months, and we will tell you if we do.
        </p>

        {/* Revocation-as-erasure, folded in from the Privacy Notice. Stated before
            adoption, not after, so the choice is genuinely informed. */}
        <h3 className="tou-h3">
          What erasure means here — please read this before adopting
        </h3>
        <p>
          <strong>What erasure does.</strong> For a commitment-based record (person, organisation,
          or single-individual AI), we erase by <strong>destroying the salt</strong> — once the salt
          is gone, your name can never be re-derived from the public commitment
          (<strong>crypto-erasure</strong>). We also delete any displayed name, any private mapping,
          and everything else we hold about you, and we add any Foundation-signed attestation to the
          signed revocation list.
        </p>
        <p>
          <strong>What erasure cannot reach:</strong> a published cryptographic signature cannot be
          un-signed, and copies others have already made cannot be recalled — this is disclosed
          before you consent.
        </p>

        <h3 className="tou-h3">6.1 For European Visitors (GDPR)</h3>
        <p>
          If you are located in the European Economic Area, the General Data Protection
          Regulation applies to our processing of your information. Our lawful bases are:{" "}
          <strong>consent</strong> (Article 6(1)(a)) for adoption, contributions, and
          opt-in email lists; <strong>legitimate interest</strong> (Article 6(1)(f)) for
          server logs, aggregate analytics, and site operation; and{" "}
          <strong>legal obligation</strong> (Article 6(1)(c)) for the consent and request
          records we keep to demonstrate compliance.
        </p>
        <p>
          You have the right to lodge a complaint with the data protection authority of your
          country of residence, place of work, or wherever the issue arose. We would rather
          you raise it with us first at {PRIVACY_MAILTO} — but that is your choice, not a
          precondition.
        </p>

        <h3 className="tou-h3">6.2 For Canadian Visitors (PIPEDA)</h3>
        <p>
          We comply with the Personal Information Protection and Electronic Documents Act.
          You have the right to access, correct, and challenge the accuracy of your personal
          information held by us.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 7 */}
      <div className="tou-section">
        <h2 className="tou-h2">7. Children</h2>
        <p>
          The Sites are not directed at children under 16. We do not knowingly collect
          personal data from children, and <strong>children are excluded from the Trust Vault
          (a feature coming soon) entirely</strong>. If we learn that we have collected data from a child under 16, we will
          delete it promptly.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 8 */}
      <div className="tou-section">
        <h2 className="tou-h2">8. International Data Transfers</h2>
        <p>
          We process personal data in Canada and with providers in the EU, the United States and
          Switzerland, under written agreements. The Steward's access from Canada to EU-hosted records
          is a transfer under <strong>Standard Contractual Clauses (Module 4)</strong>; US providers
          are covered by the <strong>EU-US Data Privacy Framework</strong> (where certified) or{" "}
          <strong>SCCs</strong>; our Swiss privacy mailbox and confirmation email rely on the{" "}
          <strong>Switzerland adequacy decision</strong>; and our EU host keeps hosted personal data
          within the <strong>EEA</strong>. A <strong>Transfer Impact Assessment</strong> records each
          flow and its safeguard. You can request a summary at {PRIVACY_MAILTO}.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 9 */}
      <div className="tou-section">
        <h2 className="tou-h2">9. Data Security</h2>
        <p>We implement reasonable measures to protect your data, including:</p>
        <ul className="tou-list">
          <li>HTTPS encryption on all pages</li>
          <li>Secure serverless functions for form submissions</li>
          <li>No storage of payment details (handled by Stripe)</li>
          <li>No user accounts or passwords to be compromised</li>
          <li>Minimal data collection as a fundamental principle</li>
        </ul>
        <p>
          No system is perfectly secure, and we do not claim otherwise. If a breach puts
          your rights and freedoms at risk, we will notify the relevant supervisory
          authority within 72 hours of becoming aware of it, and affected individuals
          without undue delay.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 10 */}
      <div className="tou-section">
        <h2 className="tou-h2">10. Third-Party Services</h2>
        <p>Your information may be handled by the following recipients:</p>
        <div className="tou-chart">
          <table>
            <thead>
              <tr>
                <th>Recipient</th>
                <th>Role</th>
                <th>Location / safeguard</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Hetzner</td>
                <td>EU host — adopter name+salt, opt-in email and selections, ledger/attestation, Witness private store (coming soon), Trust Vault grant records (coming soon)</td>
                <td>Finland (EEA)</td>
              </tr>
              <tr>
                <td>Vercel</td>
                <td>Website hosting and serverless functions</td>
                <td>US — SCCs (Module 2)</td>
              </tr>
              <tr>
                <td>Proton</td>
                <td>Confirmation email (no-reply) and the privacy@ mailbox</td>
                <td>Switzerland (adequacy)</td>
              </tr>
              <tr>
                <td>Stripe</td>
                <td>Payment processing (gifts)</td>
                <td>US — DPF / SCCs</td>
              </tr>
              <tr>
                <td>GitHub</td>
                <td>Independent controller — recipient of published ledger entries</td>
                <td>US — DPF / SCCs</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="tou-why">
          We have Article 28 data processing agreements in place with Hetzner, Proton, Vercel and
          Stripe; GitHub is an independent controller, not a processor. Each transfer is recorded in
          our Transfer Impact Assessment. We do not use social media tracking widgets, embedded
          advertising networks, or any service whose primary business model is surveillance or data
          brokerage.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 11 */}
      <div className="tou-section">
        <h2 className="tou-h2">11. Changes to This Policy</h2>
        <p>
          If we make significant changes to this policy, we will note the changes on the
          Sites and update the "Last updated" date. We will not make changes that contradict
          our core commitments — particularly the commitments in Section 3 ("What We Do Not
          Do"). Superseded versions of this policy and of the Terms of Use are published,
          dated, at <a href="/legal" className="tou-link">primedirective.dev/legal</a>.
        </p>
      </div>

      <hr className="tou-divider" />

      {/* 12 */}
      <div className="tou-section">
        <h2 className="tou-h2">12. Contact</h2>
        <p>
          For a data-subject request — access, correction, erasure, restriction, portability,
          objection, or withdrawal of consent:
        </p>
        <p><strong>{PRIVACY_MAILTO}</strong></p>
        <p>For any other privacy question or concern:</p>
        <p><strong>{MAILTO}</strong></p>
        <p>
          We will respond within one month, and will tell you if a complex request needs
          longer.
        </p>
      </div>

      <div className="tou-closing">
        <p>
          The Universal Primary Directive belongs to no one and to everyone. Your privacy
          belongs to you.
        </p>
        <p className="tou-closing-mark">primedirective.dev · conscience.wiki · {LICENCE_SHORT}</p>
      </div>
    </>
  );

  // conscience.wiki/privacy — wiki chrome.
  if (wiki) {
    return (
      <WikiLayout
        title={<>Privacy <strong>Policy</strong></>}
        tagline="What we collect, why, and what we never do."
      >
        <style>{css}</style>
        {body}
      </WikiLayout>
    );
  }

  // primedirective.dev/privacy — register-page chrome.
  return (
    <div className="register-page">
      <style>{css}</style>

      <div className="register-header">
        <a href="/" className="header-home-link"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="register-header-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>Privacy <strong>Policy</strong></h1>
        <p>What we collect, why, and what we never do.</p>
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
