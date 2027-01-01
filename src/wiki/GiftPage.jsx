// conscience.wiki/gift — the holiday gift card (Dec 2026).
//
// Two views on one route:
//   - the COMPOSER (no fragment): choose a card and a language, add a name and
//     message, then copy the link or send it by email;
//   - the RECIPIENT view (#c=…): the received card, with the sender's words.
//
// Everything the sender writes lives in the URL fragment, which never reaches a
// server. Nothing is stored, no cookie is set, and no analytics run on this page
// (src/main.jsx skips them on /gift). The sender's name and message are
// rendered as React text children only — never as HTML — so a tag in a message
// shows as the characters typed.
//
// Ported from the design (Main.dc.html, CardArt.dc.html). Fonts are the
// self-hosted Cormorant Garamond and DM Sans from /fonts.

import { useState, useEffect } from "react";
import GiftCardArt from "./GiftCardArt.jsx";
import {
  CARDS, LANGS, DEFAULT_CARD, NAME_MAX, MESSAGE_MAX, GIFT_URL, ADOPT_URL, FLAKES,
  cardById, effectiveLang, shownText, readGiftFragment, buildGiftLink, giftMailto, senderLabel,
  AI_CARD, machineGreeting,
} from "../lib/giftCard.js";

const css = `
.gift-page {
  position: relative; min-height: 100vh; box-sizing: border-box;
  background: #0f1a2e; color: #f5efe2;
  font-family: 'DM Sans', system-ui, sans-serif;
  padding: 56px 24px 80px;
}
.gift-page *, .gift-page *::before, .gift-page *::after { box-sizing: border-box; }
.gift-page a { color: #d4a853; }
.gift-page a:hover { color: #f0cf86; }
.gift-page input, .gift-page textarea, .gift-page button { font-family: 'DM Sans', system-ui, sans-serif; }
.gift-serif { font-family: 'Cormorant Garamond', Georgia, serif; font-weight: 600; }

/* Snow: fixed behind all content. */
.gift-snow { position: fixed; inset: 0; overflow: hidden; pointer-events: none; z-index: 0; }
@keyframes gift-snow-fall { 0% { transform: translate3d(0,-12px,0); } 100% { transform: translate3d(var(--drift),105vh,0); } }
.gift-flake {
  position: absolute; top: -12px; border-radius: 50%; background: #ffffff;
  animation-name: gift-snow-fall; animation-timing-function: linear;
  animation-iteration-count: infinite; will-change: transform;
}
@media (prefers-reduced-motion: reduce) {
  .gift-flake { animation: none; display: none; }
}

.gift-content { position: relative; z-index: 1; max-width: 1160px; margin: 0 auto; display: flex; flex-direction: column; gap: 48px; }
.gift-header { display: flex; flex-direction: column; align-items: center; gap: 14px; text-align: center; }
.gift-eyebrow { margin: 0; font-size: 13px; letter-spacing: 0.18em; text-transform: uppercase; color: #d4a853; }
.gift-h1 { margin: 0; font-size: 60px; line-height: 1.05; }
.gift-lede { margin: 0; max-width: 640px; font-size: 18px; line-height: 1.6; color: #d9d2c3; }
.gift-free { margin: 0; font-size: 15px; letter-spacing: 0.06em; color: #d4a853; }
.gift-h2 { margin: 0; font-size: 15px; letter-spacing: 0.14em; text-transform: uppercase; color: #d4a853; font-weight: 600; }
.gift-section { display: flex; flex-direction: column; gap: 18px; }

.gift-art { width: 100%; overflow: hidden; display: flex; align-items: center; justify-content: center; background: #0f1a2e; }
.gift-art svg { width: 100%; height: 100%; }
.ny-burst { transform-box: fill-box; transform-origin: center; opacity: 0; animation: ny-burst 4.8s ease-out infinite; animation-delay: var(--d); }
.ny-trail { opacity: 0; stroke-dasharray: 40; stroke-dashoffset: 40; animation: ny-trail 4.8s ease-out infinite; animation-delay: var(--d); }
.ny-compass { transform-box: fill-box; transform-origin: center; opacity: 0; animation: ny-compass 1.6s ease-out 1.1s forwards; }
.ny-halo { opacity: 0; animation: ny-halo 3.2s ease-in-out 2.4s infinite; }
@keyframes ny-trail { 0% { opacity: 0; stroke-dashoffset: 40; } 2% { opacity: .9; } 14% { opacity: .9; stroke-dashoffset: 0; } 20%, 100% { opacity: 0; stroke-dashoffset: 0; } }
@keyframes ny-burst { 0%, 14% { opacity: 0; transform: scale(.15); } 18% { opacity: 1; } 38% { opacity: .85; transform: scale(1); } 55%, 100% { opacity: 0; transform: scale(1.12); } }
@keyframes ny-compass { 0% { opacity: 0; transform: scale(.4); } 60% { opacity: 1; transform: scale(1.08); } 100% { opacity: 1; transform: scale(1); } }
@keyframes ny-halo { 0%, 100% { opacity: .06; } 50% { opacity: .2; } }
@media (prefers-reduced-motion: reduce) {
  .ny-burst { animation: none; opacity: .9; } .ny-trail { animation: none; opacity: 0; } .ny-compass { animation: none; opacity: 1; } .ny-halo { animation: none; opacity: .2; }
}

.gift-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 16px; }
.gift-pick {
  background: #16243d; color: #f5efe2; border: 2px solid #26375a; border-radius: 14px;
  padding: 14px 14px 18px; cursor: pointer; display: flex; flex-direction: column; gap: 10px; text-align: left;
}
.gift-pick[aria-pressed="true"] { border-color: #d4a853; }
.gift-pick-art { width: 100%; height: 120px; border-radius: 10px; overflow: hidden; }
.gift-tradition { font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase; color: #d4a853; }
.gift-pick-title { font-size: 21px; line-height: 1.15; }

.gift-compose { display: flex; flex-wrap: wrap; gap: 32px; align-items: flex-start; }
.gift-words { flex: 1 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 18px; }
.gift-label { font-size: 14px; color: #d9d2c3; }
.gift-input {
  background: #16243d; color: #f5efe2; border: 1px solid #3a4b6b; border-radius: 10px;
  padding: 14px; font-size: 16px; line-height: 1.5;
}
.gift-input::placeholder { color: #8d97ab; }
textarea.gift-input { resize: vertical; }
.gift-count { font-size: 13px; color: #a9b3c6; }

.gift-card {
  flex: 1 1 420px; min-width: 0; background: #16243d; border: 1px solid #d4a853; border-radius: 18px;
  padding: 22px; display: flex; flex-direction: column; gap: 16px;
}
.gift-card-artbtn { padding: 0; border: none; background: none; cursor: pointer; height: 190px; border-radius: 12px; overflow: hidden; display: block; width: 100%; }
.gift-card-art { height: 190px; border-radius: 12px; overflow: hidden; }
.gift-card-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }
.gift-chip { background: none; border: 1px solid #3a4b6b; color: #f5efe2; border-radius: 999px; padding: 8px 14px; font-size: 14px; cursor: pointer; }
.gift-headline { margin: 0; font-size: 34px; line-height: 1.15; }
.gift-line { margin: 0; font-size: 17px; line-height: 1.6; color: #e8e1d2; }
.gift-note { border-top: 1px solid #3a4b6b; padding-top: 14px; display: flex; flex-direction: column; gap: 8px; }
.gift-note-label { font-size: 12px; color: #a9b3c6; }
.gift-note-text { margin: 0; font-size: 16px; line-height: 1.6; white-space: pre-wrap; overflow-wrap: anywhere; }
.gift-from { margin: 0; font-size: 15px; color: #d9d2c3; }

.gift-page a.gift-adopt {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 10px;
  background: #d4a853; color: #0f1a2e; text-decoration: none; font-weight: 600; font-size: 16px;
  padding: 13px 20px; border-radius: 999px;
}
.gift-page a.gift-adopt:hover { background: #f0cf86; color: #0f1a2e; }

.gift-link {
  background: #16243d; border: 1px solid #3a4b6b; border-radius: 12px; padding: 14px 16px;
  font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 14px; color: #d9d2c3;
  overflow-wrap: anywhere; user-select: all;
}
.gift-actions { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.gift-btn {
  background: #d4a853; color: #0f1a2e; border: none; border-radius: 999px;
  padding: 13px 22px; font-size: 16px; font-weight: 600; cursor: pointer; text-decoration: none;
  display: inline-flex; align-items: center;
}
.gift-page a.gift-btn { color: #0f1a2e; }
.gift-page a.gift-btn:hover { background: #f0cf86; color: #0f1a2e; }
.gift-page a.gift-btn-outline {
  display: inline-flex; align-items: center; border: 1px solid #d4a853; color: #f5efe2;
  text-decoration: none; border-radius: 999px; padding: 12px 22px; font-size: 16px;
}
.gift-copy-failed { font-size: 14px; color: #f0cf86; }
.gift-privacy { margin: 0; font-size: 14px; line-height: 1.6; color: #a9b3c6; max-width: 760px; }

.gift-back { align-self: flex-start; background: none; border: 1px solid #3a4b6b; color: #f5efe2; border-radius: 999px; padding: 10px 18px; font-size: 15px; cursor: pointer; }
.gift-langs-top { display: flex; flex-wrap: wrap; gap: 28px; align-items: center; }
.gift-langs-art { flex: 0 1 320px; height: 220px; border-radius: 14px; overflow: hidden; border: 1px solid #d4a853; }
.gift-langs-intro { flex: 1 1 380px; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
.gift-langs-h1 { margin: 0; font-size: 44px; line-height: 1.1; }
.gift-langs-p { margin: 0; font-size: 16px; line-height: 1.6; color: #d9d2c3; }
.gift-langs-list { display: flex; flex-direction: column; gap: 12px; }
.gift-lang-row {
  background: #16243d; border: 1px solid #26375a; border-radius: 14px; padding: 18px 20px;
  display: flex; flex-wrap: wrap; gap: 16px; align-items: center; justify-content: space-between;
}
.gift-lang-row.is-current { border: 2px solid #d4a853; }
.gift-lang-text { flex: 1 1 420px; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.gift-lang-name { font-size: 13px; color: #d4a853; }
.gift-lang-headline { font-size: 26px; line-height: 1.3; font-weight: 600; }
.gift-lang-line { font-size: 16px; line-height: 1.5; color: #d9d2c3; }

.gift-received { max-width: 640px; width: 100%; margin: 0 auto; display: flex; flex-direction: column; gap: 28px; }
.gift-received .gift-card { flex: none; }
.gift-received-actions { display: flex; flex-direction: column; align-items: center; gap: 14px; }
.gift-page a.gift-send-own {
  display: inline-flex; align-items: center; justify-content: center;
  background: #d4a853; color: #0f1a2e; text-decoration: none; font-weight: 700;
  font-size: 18px; padding: 16px 30px; border-radius: 999px;
}
.gift-page a.gift-send-own:hover { background: #f0cf86; color: #0f1a2e; }

.gift-ai { border-top: 1px solid #3a4b6b; padding-top: 14px; display: flex; flex-direction: column; gap: 10px; }
.gift-ai-row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
.gift-ai-btn {
  background: none; border: 1px solid #d4a853; color: #f5efe2; border-radius: 999px;
  padding: 9px 16px; font-size: 14px; cursor: pointer;
}
.gift-ai-label { font-size: 13px; color: #d9d2c3; }
.gift-ai-code {
  margin: 0; background: #0f1a2e; border: 1px solid #3a4b6b; border-radius: 10px; padding: 12px 14px;
  font-family: 'JetBrains Mono', ui-monospace, monospace; font-size: 12px; line-height: 1.5; color: #d9d2c3;
  white-space: pre-wrap; overflow-wrap: anywhere; user-select: all;
}

@media (max-width: 600px) {
  .gift-h1 { font-size: 42px; }
  .gift-langs-h1 { font-size: 34px; }
  .gift-headline { font-size: 28px; }
}
`;

function CompassMark() {
  return (
    <svg viewBox="0 0 32 32" width="36" height="36" role="img" aria-label="Compass Mark">
      <circle cx="16" cy="17" r="11" fill="none" stroke="#d4a853" strokeWidth="0.9" />
      <path d="M16 1 L18.6 14.4 L27 17 L18.6 19.6 L16 28 L13.4 19.6 L5 17 L13.4 14.4 Z" fill="#d4a853" />
    </svg>
  );
}

function Snow() {
  return (
    <div className="gift-snow" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          className="gift-flake"
          style={{
            left: `${f.left}%`, width: `${f.size}px`, height: `${f.size}px`, opacity: f.op,
            "--drift": `${f.drift}px`, animationDuration: `${f.dur}s`, animationDelay: `-${f.delay}s`,
          }}
        />
      ))}
    </div>
  );
}

// The sender's words, as text only. `from` and `message` are plain strings from
// the fragment and are only ever React text children (escaped by React).
function SenderWords({ from, message }) {
  if (message) {
    return (
      <div className="gift-note">
        <span className="gift-note-label">
          A message from <bdi>{from || "the sender"}</bdi>, not from the Foundation
        </span>
        <p className="gift-note-text">{message}</p>
      </div>
    );
  }
  if (from) {
    return (
      <div className="gift-note">
        <p className="gift-from">From <bdi>{from}</bdi></p>
      </div>
    );
  }
  return null;
}

// The AI to AI card only: the same greeting as machine-readable JSON, rendered
// as text only (a React text child inside <pre>, never HTML).
function AiExtras({ card, lang, from }) {
  const [copied, setCopied] = useState("idle"); // idle | copied | failed
  const json = machineGreeting({ card, lang, from });
  if (card !== AI_CARD || !json) return null;

  const copyJson = () => {
    try {
      navigator.clipboard.writeText(json).then(() => setCopied("copied"), () => setCopied("failed"));
    } catch {
      setCopied("failed");
    }
  };

  return (
    <div className="gift-ai">
      <span className="gift-ai-label">For AI systems: the same greeting, machine-readable.</span>
      <pre className="gift-ai-code"><code>{json}</code></pre>
      <div className="gift-ai-row">
        <button type="button" className="gift-ai-btn" onClick={copyJson}>{copied === "copied" ? "Copied" : "Copy for an AI"}</button>
        {copied === "failed" && <span className="gift-copy-failed" role="status">Couldn't copy. Select the text above and copy it.</span>}
      </div>
    </div>
  );
}

// The received card. Pure: renders from `received` (parseGiftFragment's result)
// alone, so test/gift-card.test.js can render it on the server.
export function RecipientView({ received }) {
  const card = cardById(received.card);
  const shown = shownText(card, received.lang);
  return (
    <div className="gift-received">
      <header className="gift-header">
        <CompassMark />
        <p className="gift-eyebrow">A card for you</p>
      </header>
      <article className="gift-card" aria-label="Your card">
        <div className="gift-card-art"><GiftCardArt kind={card.id} h={190} /></div>
        <span className="gift-tradition">{card.tradition}</span>
        <h1 className="gift-headline gift-serif" dir={shown.dir} lang={shown.lang}>{shown.headline}</h1>
        <p className="gift-line" dir={shown.dir} lang={shown.lang}>{shown.line}</p>
        <SenderWords from={received.from} message={received.message} />
        <AiExtras card={card.id} lang={received.lang} from={received.from} />
      </article>
      <div className="gift-received-actions">
        <a className="gift-adopt" href={ADOPT_URL}>✦ Adopt the AI Conscience — free</a>
        <a className="gift-send-own" href={GIFT_URL}>Send your own card</a>
      </div>
    </div>
  );
}

// Shown while a link's card is being read, instead of a flash of the composer.
export function OpeningCard() {
  return (
    <div className="gift-received">
      <header className="gift-header">
        <CompassMark />
        <p className="gift-eyebrow" role="status">Opening your card…</p>
      </header>
    </div>
  );
}

// Shown when a #k= token cannot be decoded here.
export function UnreadableCard() {
  return (
    <div className="gift-received">
      <header className="gift-header">
        <CompassMark />
        <p className="gift-lede" role="alert">This card couldn't be opened in this browser. Try a newer browser.</p>
      </header>
      <div className="gift-received-actions">
        <a className="gift-send-own" href={GIFT_URL}>Send your own card</a>
      </div>
    </div>
  );
}

function LanguagesView({ card, lang, onPick, onBack }) {
  return (
    <div className="gift-section" style={{ gap: 28 }}>
      <button type="button" className="gift-back" onClick={onBack}>← Back to your card</button>
      <div className="gift-langs-top">
        <div className="gift-langs-art"><GiftCardArt kind={card.id} h={220} /></div>
        <div className="gift-langs-intro">
          <span className="gift-tradition">{card.tradition} · in other languages</span>
          <h1 className="gift-langs-h1 gift-serif">One greeting, many voices</h1>
          <p className="gift-langs-p">This page is written in English. Each greeting below is offered in its own language as a gift. Choose the one your recipient speaks, and the card opens in that language.</p>
        </div>
      </div>
      <div className="gift-langs-list">
        {Object.keys(card.langs).map((code) => (
          <div key={code} className={`gift-lang-row${code === lang ? " is-current" : ""}`}>
            <div className="gift-lang-text">
              <span className="gift-lang-name">{LANGS[code][0]} · {LANGS[code][1]}</span>
              <span className="gift-lang-headline" dir={LANGS[code][2]} lang={code}>{card.langs[code]}</span>
              <span className="gift-lang-line" dir={LANGS[code][2]} lang={code}>{LANGS[code][3]}</span>
            </div>
            <button type="button" className="gift-btn" onClick={() => onPick(code)}>Send this version</button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Composer() {
  const [picked, setPicked] = useState(DEFAULT_CARD);
  const [lang, setLang] = useState("en");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [copy, setCopy] = useState("idle"); // idle | copied | failed
  const [view, setView] = useState("main");

  const card = cardById(picked);
  const l = effectiveLang(card, lang);
  const shown = shownText(card, lang);
  const trimmedName = name.trim();
  // The link is built asynchronously (the token may be compressed). Until it is
  // ready the copy and email actions wait.
  const [link, setLink] = useState("");
  useEffect(() => {
    let live = true;
    setLink("");
    buildGiftLink({ card: card.id, lang: l, from: name, message: note }).then(
      (built) => { if (live) setLink(built); },
      () => { if (live) setLink(""); },
    );
    return () => { live = false; };
  }, [card.id, l, name, note]);
  const mailto = link ? giftMailto({ card: card.id, link, from: name }) : undefined;

  const changed = (fn) => (e) => { fn(e.target.value); setCopy("idle"); };
  const doCopy = () => {
    if (!link) return;
    try {
      navigator.clipboard.writeText(link).then(() => setCopy("copied"), () => setCopy("failed"));
    } catch {
      setCopy("failed");
    }
  };

  if (view === "langs") {
    return (
      <LanguagesView
        card={card}
        lang={lang}
        onPick={(code) => { setLang(code); setView("main"); setCopy("idle"); }}
        onBack={() => setView("main")}
      />
    );
  }

  return (
    <div className="gift-section" style={{ gap: 48 }}>
      <header className="gift-header">
        <CompassMark />
        <p className="gift-eyebrow">conscience.wiki · Season of giving</p>
        <h1 className="gift-h1 gift-serif">Give the gift of conscience</h1>
        <p className="gift-lede">Choose a card, add your own words, and send the link however you like. A conscience can only be chosen by each person for themselves, so what you give is the invitation.</p>
        <p className="gift-free">Free to send · free to adopt</p>
      </header>

      <section className="gift-section">
        <h2 className="gift-h2">1 · Choose a card</h2>
        <div className="gift-grid">
          {CARDS.map((c) => (
            <button
              key={c.id}
              type="button"
              className="gift-pick"
              aria-pressed={c.id === picked ? "true" : "false"}
              onClick={() => { setPicked(c.id); setLang("en"); setCopy("idle"); }}
            >
              <div className="gift-pick-art"><GiftCardArt kind={c.id} h={120} /></div>
              <span className="gift-tradition">{c.tradition}</span>
              <span className="gift-pick-title gift-serif">{c.title}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="gift-compose">
        <div className="gift-words">
          <h2 className="gift-h2">2 · Add your words</h2>
          <label htmlFor="gift-name" className="gift-label">Your name, as the recipient knows you</label>
          <input id="gift-name" className="gift-input" type="text" value={name} onChange={changed(setName)} maxLength={NAME_MAX} placeholder="e.g. Aunt Rosa" autoComplete="off" />
          <label htmlFor="gift-note" className="gift-label">Your message (optional)</label>
          <textarea id="gift-note" className="gift-input" value={note} onChange={changed(setNote)} maxLength={MESSAGE_MAX} rows={5} placeholder="A few words of your own" />
          <span className="gift-count">{note.length} / {MESSAGE_MAX} characters · plain text only</span>
        </div>

        <article className="gift-card" aria-label="Card preview">
          <button type="button" className="gift-card-artbtn" onClick={() => setView("langs")} aria-label="See this card in other languages">
            <GiftCardArt kind={card.id} h={190} />
          </button>
          <div className="gift-card-row">
            <span className="gift-tradition">{card.tradition}</span>
            <button type="button" className="gift-chip" onClick={() => setView("langs")}>
              {l ? `Language: ${LANGS[l][0]} · change` : "See it in other languages"}
            </button>
          </div>
          <h3 className="gift-headline gift-serif" dir={shown.dir} lang={shown.lang}>{shown.headline}</h3>
          <p className="gift-line" dir={shown.dir} lang={shown.lang}>{shown.line}</p>
          {note.trim() && (
            <div className="gift-note">
              <span className="gift-note-label">{senderLabel(trimmedName)}</span>
              <p className="gift-note-text">{note}</p>
            </div>
          )}
          <AiExtras card={card.id} lang={lang} from={trimmedName} />
          <a className="gift-adopt" href={ADOPT_URL}>✦ Adopt the AI Conscience — free</a>
        </article>
      </section>

      <section className="gift-section" style={{ gap: 14 }}>
        <h2 className="gift-h2">3 · Send it your way</h2>
        <div className="gift-link">{link || " "}</div>
        <div className="gift-actions">
          <button type="button" className="gift-btn" onClick={doCopy} disabled={!link}>{copy === "copied" ? "Link copied" : "Copy link"}</button>
          <a className="gift-btn-outline" href={mailto} aria-disabled={!link}>Send by email</a>
          {copy === "failed" && (
            <span className="gift-copy-failed" role="status">Couldn't copy. Select the link above and copy it.</span>
          )}
        </div>
        <p className="gift-privacy">Your name and message travel inside the link itself. The Foundation never receives them, and nothing is stored. The card your recipient opens shows your words as plain text, marked as coming from you.</p>
      </section>
    </div>
  );
}

// Which view a fragment's state shows: "opening" while it is read, then the
// card, the unreadable note, or the composer.
export function giftView(state) {
  if (state.kind === "opening") return <OpeningCard />;
  if (state.kind === "card") return <RecipientView received={state.received} />;
  if (state.kind === "unreadable") return <UnreadableCard />;
  return <Composer />;
}

export default function GiftPage() {
  // A link with a fragment starts as "opening" (decoding may decompress), so
  // the composer never flashes up before the card.
  const hasHash = () => typeof window !== "undefined" && window.location.hash.length > 1;
  const [state, setState] = useState(() => ({ kind: hasHash() ? "opening" : "none" }));

  useEffect(() => {
    document.title = "Give the gift of conscience";
    let live = true;
    const read = () => {
      readGiftFragment(window.location.hash).then(
        (r) => { if (live) setState(r); },
        () => { if (live) setState({ kind: "unreadable" }); },
      );
    };
    read();
    const onHash = () => { read(); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => { live = false; window.removeEventListener("hashchange", onHash); };
  }, []);

  return (
    <div className="gift-page">
      <style>{css}</style>
      <Snow />
      <div className="gift-content">
        {giftView(state)}
      </div>
    </div>
  );
}
