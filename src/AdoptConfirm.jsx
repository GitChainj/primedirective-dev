// src/AdoptConfirm.jsx — /adopt/confirm
//
// Second step of the human adoption flow (D4/D5). Reads the HMAC token from the
// email link, POSTs it to /api/adopt-confirm (which creates the ledger issue),
// then renders the certificate(s), generates the Seal/Mark PNG in-browser and
// POSTs it to /api/send-welcome, and — for a registered organisation — polls
// /api/adopt-status until a steward verifies it, revealing the Mark (D6).

import { useEffect, useMemo, useRef, useState } from "react";
import ConscienceMark, { renderSealPngBlob } from "./ConscienceMark.jsx";
import MarkScope from "./MarkScope.jsx";
import { LICENCE_LINE } from "./FoundationFooter.jsx";
import {
  SALT_PANEL, saltPanelParagraph, showSaltPanel, welcomeRequestBody,
  confirmWithRetry, SECOND_OPENING_TEXT, STUCK_MESSAGE, ERASED_TEXT, SEND_LIMIT_TEXT,
  markNameFor, orgLabelFor, ventureCaptionFor, nameSaltCheckUrl, tokenFromHash,
} from "./lib/confirmPage.js";

// The adopter's salt, shown once on this page and nowhere else. It is held only
// in this view's memory: never emailed, logged, or written to storage.
function SaltPanel({ salt, commitment, nameDisplayed, recipe, reference }) {
  const [copied, setCopied] = useState(false);
  const saltRef = useRef(null);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(salt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable: select the salt so it can be copied by hand.
      const el = saltRef.current;
      if (el && window.getSelection) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  };
  return (
    <div className="ac-salt" role="region" aria-label={SALT_PANEL.heading}>
      <p className="ac-salt-heading">{SALT_PANEL.heading}</p>
      <p className="ac-salt-label">{SALT_PANEL.commitmentLabel}</p>
      <p className="ac-salt-value">{commitment}</p>
      <p className="ac-salt-label">{SALT_PANEL.saltLabel}</p>
      <p className="ac-salt-value" ref={saltRef}>{salt}</p>
      <button type="button" className="ac-salt-copy" onClick={copy}>
        {copied ? SALT_PANEL.copied : SALT_PANEL.copy}
      </button>
      <p className="ac-salt-text">{saltPanelParagraph({ nameDisplayed, recipe })}</p>
      {reference && (
        <p className="ac-salt-text ac-salt-check">
          <a href={nameSaltCheckUrl(reference)} target="_blank" rel="noopener noreferrer">{SALT_PANEL.checkLink}</a>
        </p>
      )}
    </div>
  );
}

// The token arrives in the fragment (/adopt/confirm#token=…). It is read once per
// page load and cleared from the address bar straight away, before the confirm
// POST. The read is cached here rather than in a hook, so a second render (React
// StrictMode renders twice in development) never sees the already-cleared hash.
let takenToken = null;
function tokenFromUrl() {
  if (takenToken === null) {
    takenToken = tokenFromHash(window.location.hash);
    if (window.location.hash) window.history.replaceState(null, "", window.location.pathname);
  }
  return takenToken;
}
function longDate(iso) {
  if (!iso) return "";
  try {
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric" })
      .format(new Date(`${iso}T00:00:00`));
  } catch {
    return iso;
  }
}
async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  let bin = "";
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export default function AdoptConfirm() {
  const token = useMemo(tokenFromUrl, []);
  const [state, setState] = useState(token ? "confirming" : "error");
  const [error, setError] = useState(token ? "" : "This confirmation link is missing its token.");
  const [result, setResult] = useState(null);
  const [verified, setVerified] = useState(false);
  const [emailState, setEmailState] = useState("idle"); // idle | sending | sent | failed
  const confirmedRef = useRef(false);

  const reference = result?.reference || "";
  const dateLong = longDate(result?.date);
  const isOrg = result?.path === "organisation";
  const isVenture = result?.tier === "venture";
  // The ONE name every Mark on this page carries — on screen, in its downloads
  // and in the welcome email's attachments: the adopter's name (the
  // organisation's for an organisation) only when it is displayed, and no name
  // otherwise. A representative's personal name never appears on any Mark.
  const markName = markNameFor(result);

  // ── Confirm exactly once ──
  useEffect(() => {
    if (!token || confirmedRef.current) return;
    confirmedRef.current = true;
    (async () => {
      // Retries a small fixed number of times while another opening of this
      // link is still being recorded (409), then stops — no endless retry.
      const outcome = await confirmWithRetry(async () => {
        const res = await fetch("/api/adopt-confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token }),
        });
        return { status: res.status, json: await res.json().catch(() => ({})) };
      });
      if (outcome.kind === "success") {
        setResult(outcome.json);
        setState("success");
      } else if (outcome.kind === "stuck") {
        setState("stuck");
      } else if (outcome.kind === "erased") {
        setState("erased");
      } else {
        setError(outcome.message);
        setState("error");
      }
    })();
  }, [token]);

  // ── Send the welcome email (with the Seal PNG) ──
  const sendWelcome = async () => {
    if (!result) return;
    setEmailState("sending");
    try {
      const attachments = [];
      // The Mark that travels by email carries markName: the adopter's name only
      // when it is displayed, otherwise an empty name, which injectSeal omits
      // cleanly (91a3096). Never a representative's personal name.
      const sealBlob = await renderSealPngBlob({
        kind: "seal", orientation: "vertical", name: markName, date: dateLong, reference, uid: "seal",
      });
      attachments.push({ filename: `${reference || "UPD"}-mark.png`, content: await blobToBase64(sealBlob) });
      // Include the organisation Mark too, once it has been verified.
      if (isOrg && verified) {
        const markBlob = await renderSealPngBlob({
          kind: "mark", orientation: "vertical", name: markName, date: dateLong, reference, uid: "mark",
        });
        attachments.push({ filename: `${reference || "UPD"}-mark.png`, content: await blobToBase64(markBlob) });
      }
      const res = await fetch("/api/send-welcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // No salt, commitment or recipe: the welcome email never carries them.
        body: JSON.stringify(welcomeRequestBody({ token, reference, result, attachments })),
      });
      setEmailState(res.ok ? "sent" : res.status === 429 ? "limit" : "failed");
    } catch {
      setEmailState("failed");
    }
  };

  // Auto-send the welcome once, on the FIRST opening only. A repeat opening
  // (already_confirmed) sends nothing.
  const sentRef = useRef(false);
  useEffect(() => {
    if (state === "success" && result && !result.already_confirmed && !sentRef.current) {
      sentRef.current = true;
      sendWelcome();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  // ── Poll verification status for registered organisations ──
  useEffect(() => {
    if (state !== "success" || !result?.markEligible || verified) return;
    const issue = result.issueNumber;
    if (!issue) return;
    let stop = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/adopt-status?issue=${issue}`);
        const json = await res.json().catch(() => ({}));
        if (!stop && json.verified) setVerified(true);
      } catch { /* transient — try again next tick */ }
    };
    tick();
    const id = setInterval(tick, 20000);
    return () => { stop = true; clearInterval(id); };
  }, [state, result, verified]);

  return (
    <div className="ac-page">
      <style>{css}</style>

      <div className="ac-header">
        <a href="/" className="ac-home"><img src="/brand/mark/compass-gold-16px.svg" alt="" style={{width:'0.75em',height:'0.75em',verticalAlign:'-0.1em',marginRight:'0.35em'}} />primedirective.dev</a>
        <div className="ac-mark"><img src="/brand/mark/compass-gold-64px.svg" alt="" style={{display:'block',margin:'0 auto',width:'48px',height:'48px'}} /></div>
        <h1>Adopt the <strong>Universal Primary Directive</strong></h1>
      </div>

      <div className="ac-body">
        {state === "confirming" && (
          <p className="ac-status">Confirming your adoption…</p>
        )}

        {state === "stuck" && (
          <div className="ac-panel" role="status">
            <p>{STUCK_MESSAGE}</p>
          </div>
        )}

        {state === "erased" && (
          <div className="ac-panel warn" role="status">
            <p>{ERASED_TEXT}</p>
            <p><a href="/adopt">The adoption form →</a></p>
          </div>
        )}

        {state === "error" && (
          <div className="ac-panel warn">
            <h2>We couldn't confirm this adoption</h2>
            <p>{error}</p>
            <p>
              You can <a href="/adopt">begin again</a>, or write to{" "}
              <a href="mailto:human@primedirective.dev">human@primedirective.dev</a> and
              we'll complete it personally.
            </p>
          </div>
        )}

        {state === "success" && result && (
          <div className="ac-success">
            <h2 className="ac-welcome">Welcome to the Covenant.</h2>

            {result.display_blocked && (
              <div className="ac-display-blocked" role="status">
                <p>
                  Your adoption is complete. The name you gave is not shown on the
                  public ledger; your record shows your commitment only. If you
                  think this is a mistake, write to us at{" "}
                  <a href="mailto:privacy@primedirective.dev">privacy@primedirective.dev</a>.
                </p>
              </div>
            )}

            {/* Primary certificate — the Seal, always issued */}
            <div className="ac-cert">
              <div className="ac-cert-label">
                Your Conscience Mark
              </div>
              <ConscienceMark
                kind="seal"
                orientation="vertical"
                name={markName}
                date={dateLong}
                reference={reference}
              />
              {isVenture && ventureCaptionFor(result) && (
                <p className="ac-cert-caption">{ventureCaptionFor(result)}</p>
              )}
            </div>

            {/* Organisation Mark — gated on steward verification (D6) */}
            {isOrg && (
              <div className="ac-cert">
                <div className="ac-cert-label">{orgLabelFor(result)}</div>
                {verified ? (
                  <>
                    <div className="ac-verified-badge">✓ Verified organisation</div>
                    <ConscienceMark
                      kind="mark"
                      orientation="vertical"
                      name={markName}
                      date={dateLong}
                      reference={reference}
                    />
                  </>
                ) : result.markEligible ? (
                  <div className="ac-pending">
                    <p>
                      Your organisation Mark unlocks once a steward has verified your
                      registration against the public registry. This page updates
                      automatically — you may keep it open, or return via your welcome
                      email. Your Conscience Mark above is yours to use now.
                    </p>
                  </div>
                ) : (
                  <div className="ac-pending">
                    <p>
                      Unregistered groups receive the Conscience Mark. If you register the entity
                      later, write to{" "}
                      <a href="mailto:human@primedirective.dev">human@primedirective.dev</a>{" "}
                      to add the Mark.
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Governing Regulations §4.7: the short form wherever the Mark
                appears — once, after the certificate(s), before the salt panel. */}
            <MarkScope variant="short" />

            {result.already_confirmed && (
              <div className="ac-salt" role="status">
                <p className="ac-salt-text">{SECOND_OPENING_TEXT}</p>
                {result.adopter_commitment && (
                  <>
                    <p className="ac-salt-label" style={{ marginTop: ".8rem" }}>{SALT_PANEL.commitmentLabel}</p>
                    <p className="ac-salt-value">{result.adopter_commitment}</p>
                  </>
                )}
              </div>
            )}

            {showSaltPanel(result) && (
              <SaltPanel
                salt={result.salt}
                commitment={result.adopter_commitment}
                nameDisplayed={result.name_displayed === true}
                recipe={result.commitment_recipe}
                reference={reference}
              />
            )}

            {reference && (
              <div className="ac-artifact">
                <a
                  className="ac-artifact-btn"
                  href={`/api/generate-artifact?ref=${encodeURIComponent(reference)}`}
                >
                  Download your Certified AI Conscience artifact
                </a>
                <p className="ac-artifact-help">
                  One zip file. Three simple files. Paste the prompt into your AI's
                  system prompt to activate the Certified AI Conscience.
                </p>
              </div>
            )}

            <div className="ac-meta">
              {reference && (
                <p>
                  Your reference is <strong>{reference}</strong>. Anyone can verify it at{" "}
                  <a href={`https://conscience.wiki/verify/${reference}`} target="_blank" rel="noopener noreferrer">
                    conscience.wiki/verify/{reference}
                  </a>.
                </p>
              )}
              <p>
                The AI Conscience is yours — paste it into any AI's system prompt.{" "}
                <a href="/api/fragment.txt" download="upd-ai-conscience.txt">Download the Conscience →</a>
              </p>
              {result.issueUrl && (
                <p>
                  <a href={result.issueUrl} target="_blank" rel="noopener noreferrer">
                    View your ledger entry →
                  </a>
                </p>
              )}
              <p>
                The Directive is free and always will be. If it's of value to you,
                you're welcome to help keep it so — <a href="/give">Give</a>.
              </p>
            </div>

            <div className="ac-email-status">
              {emailState === "sending" && <span>Emailing your Conscience Mark…</span>}
              {emailState === "sent" && (
                <span>We've emailed your Conscience Mark to you. Not arrived? <button type="button" className="ac-link-btn" onClick={sendWelcome}>Resend email</button></span>
              )}
              {emailState === "failed" && (
                <span>We couldn't email your Conscience Mark. <button type="button" className="ac-link-btn" onClick={sendWelcome}>Try again</button> — it is downloadable above regardless.</span>
              )}
              {emailState === "limit" && <span>{SEND_LIMIT_TEXT}</span>}
            </div>
          </div>
        )}
      </div>

      <div className="ac-footer">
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
.ac-page { min-height:100vh; background:var(--cream); font-family:var(--sans); color:var(--text); }
.ac-header {
  background:linear-gradient(170deg,var(--deep) 0%,var(--ocean) 50%,var(--mid) 100%);
  padding:3rem 1.5rem 2.5rem; text-align:center; position:relative;
}
.ac-home { display:inline-block; color:var(--gold); text-decoration:none; font-size:.85rem; letter-spacing:.06em; margin-bottom:1.2rem; opacity:.85; }
.ac-home:hover { opacity:1; }
.ac-mark { font-size:2rem; color:var(--gold); margin-bottom:.8rem; }
.ac-header h1 { font-family:var(--serif); color:#fff; font-weight:300; font-size:clamp(1.5rem,4vw,2.2rem); letter-spacing:.04em; }
.ac-header h1 strong { font-weight:600; color:var(--gold-light); }
.ac-body { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 1rem; }
.ac-status { text-align:center; color:var(--text-light); font-size:1.05rem; padding:3rem 0; }
.ac-welcome { font-family:var(--serif); font-size:clamp(1.8rem,5vw,2.6rem); font-weight:300; color:var(--mid); text-align:center; margin-bottom:2rem; }
.ac-cert { margin:0 auto 2.5rem; display:flex; flex-direction:column; align-items:center; }
.ac-cert-label { font-size:.72rem; letter-spacing:.14em; text-transform:uppercase; color:var(--gold); font-weight:600; margin-bottom:1rem; text-align:center; }
.ac-cert-caption { margin-top:1rem; font-family:var(--serif); font-style:italic; color:var(--text-light); text-align:center; }
.ac-verified-badge { color:#1b7a4b; font-weight:700; font-size:.95rem; margin-bottom:1rem; }
.ac-display-blocked { background:rgba(212,168,83,.07); border:1px solid rgba(212,168,83,.4); border-radius:10px; padding:1.1rem 1.35rem; max-width:480px; margin:0 auto 2rem; }
.ac-display-blocked p { color:var(--text); line-height:1.65; font-size:.95rem; margin:0; }
.ac-display-blocked a { color:var(--sky); text-decoration:none; }
.ac-display-blocked a:hover { color:var(--gold); }
.ac-salt { background:rgba(10,22,40,.04); border:1px solid rgba(10,22,40,.12); border-radius:10px; padding:1.1rem 1.35rem; max-width:480px; margin:0 auto 2rem; }
.ac-salt-heading { font-weight:700; color:var(--mid); margin:0 0 .7rem; }
.ac-salt-label { font-size:.8rem; color:var(--text-light); margin:0 0 .2rem; }
.ac-salt-value { font-family:ui-monospace,Menlo,Consolas,monospace; font-size:.8rem; word-break:break-all; color:var(--mid); margin:0 0 .8rem; }
.ac-salt-copy { font-family:var(--sans); font-weight:700; font-size:.8rem; letter-spacing:.04em; background:var(--gold); color:var(--deep); border:none; border-radius:6px; padding:.45rem .9rem; cursor:pointer; margin:0 0 .9rem; }
.ac-salt-text { font-size:.9rem; line-height:1.65; color:var(--text); margin:0; }
.ac-salt-check { margin-top:.8rem; }
.ac-salt-check a { color:var(--gold); font-weight:600; }
.ac-pending { background:rgba(212,168,83,.07); border:1px dashed rgba(212,168,83,.4); border-radius:10px; padding:1.25rem 1.4rem; max-width:420px; }
.ac-pending p { color:var(--text); line-height:1.65; font-size:.95rem; }
.ac-pending a, .ac-meta a, .ac-panel a { color:var(--sky); text-decoration:none; }
.ac-pending a:hover, .ac-meta a:hover, .ac-panel a:hover { color:var(--gold); }
.ac-meta { border-top:1px solid rgba(0,0,0,.08); padding-top:1.5rem; margin-top:1rem; }
.ac-meta p { line-height:1.7; margin-bottom:.8rem; color:var(--text); }
.ac-meta strong { color:var(--deep); }
.ac-artifact { text-align:center; margin:0.5rem 0 2rem; }
.ac-artifact-btn {
  display:inline-block; background:var(--gold); color:var(--deep);
  font-family:var(--sans); font-weight:700; font-size:0.9rem; letter-spacing:0.04em;
  text-decoration:none; padding:0.95rem 1.9rem; border-radius:8px;
  transition:background 0.2s, transform 0.15s;
}
.ac-artifact-btn:hover { background:var(--gold-light); transform:translateY(-1px); }
.ac-artifact-help { margin:0.85rem auto 0; max-width:44ch; font-size:0.9rem; line-height:1.6; color:var(--text-light); }
.ac-email-status { margin-top:1.5rem; text-align:center; font-size:.92rem; color:var(--text-light); }
.ac-link-btn { background:none; border:none; padding:0; color:var(--sky); font:inherit; cursor:pointer; text-decoration:underline; text-underline-offset:2px; }
.ac-link-btn:hover { color:var(--gold); }
.ac-panel { background:#fff; border:1px solid rgba(0,0,0,.08); border-radius:12px; padding:1.75rem; }
.ac-panel.warn { border-color:rgba(178,38,30,.35); background:rgba(178,38,30,.04); }
.ac-panel h2 { font-family:var(--serif); font-size:1.4rem; color:var(--mid); margin-bottom:.6rem; }
.ac-panel.warn h2 { color:#b3261e; }
.ac-panel p { line-height:1.65; margin-bottom:.75rem; }
.ac-panel p:last-child { margin-bottom:0; }
.ac-footer { max-width:640px; margin:0 auto; padding:2.5rem 1.5rem 3rem; text-align:center; }
.ac-footer a { color:var(--sky); text-decoration:none; font-size:.9rem; }
.ac-footer a:hover { color:var(--gold); }
.ac-footer p { margin-top:.8rem; font-size:.8rem; color:var(--text-light); }
`;
