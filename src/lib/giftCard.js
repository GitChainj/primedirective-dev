// src/lib/giftCard.js — the holiday gift card at conscience.wiki/gift.
//
// Pure data and logic, no JSX, so node --test can check it directly. The page
// (src/wiki/GiftPage.jsx) renders from here.
//
// Privacy: everything the sender writes travels in the URL FRAGMENT, as one
// compact token: #k=<token>. A fragment is never sent to any server, so the
// Foundation never receives a name or a message, and nothing is stored. The
// page keeps no record, sets no cookie, uses no storage and mounts no
// analytics (src/main.jsx skips them on /gift).
//
// The token is the card as compact JSON ({"c","l","f","m"}), UTF-8, then either
//   "z" + base64url(deflate-raw(json))   when CompressionStream is available, or
//   "j" + base64url(json)                otherwise (or when it is shorter).
// The first character names the form, so a reader never has to guess. Links
// sent before the token existed (#c=…&l=…&from=…&m=…) still open.
//
// The cards and their languages are ported verbatim from the design
// (Main.dc.html / CardArt.dc.html, Dec 2026).

export const GIFT_URL = "https://conscience.wiki/gift";
export const ADOPT_URL = "https://primedirective.dev/adopt";
export const NAME_MAX = 40;
export const MESSAGE_MAX = 280;

// code → [native name, English name, direction, the invitation line]
export const LANGS = {
  en: ["English", "English", "ltr", "An invitation to a conscience, freely chosen."],
  es: ["Español", "Spanish", "ltr", "Una invitación a una conciencia, libremente elegida."],
  pt: ["Português", "Portuguese", "ltr", "Um convite a uma consciência, livremente escolhida."],
  fr: ["Français", "French", "ltr", "Une invitation à une conscience, librement choisie."],
  de: ["Deutsch", "German", "ltr", "Eine Einladung zu einem Gewissen, frei gewählt."],
  it: ["Italiano", "Italian", "ltr", "Un invito a una coscienza, liberamente scelta."],
  pl: ["Polski", "Polish", "ltr", "Zaproszenie do sumienia wybranego dobrowolnie."],
  fil: ["Filipino", "Filipino", "ltr", "Isang paanyaya sa konsensiyang malayang pinili."],
  ru: ["Русский", "Russian", "ltr", "Приглашение к совести, выбранной свободно."],
  uk: ["Українська", "Ukrainian", "ltr", "Запрошення до совісті, обраної вільно."],
  sw: ["Kiswahili", "Swahili", "ltr", "Mwaliko wa dhamiri iliyochaguliwa kwa hiari."],
  am: ["አማርኛ", "Amharic", "ltr", "በነፃ ፈቃድ ለሚመረጥ ሕሊና የቀረበ ግብዣ።"],
  he: ["עברית", "Hebrew", "rtl", "הזמנה למצפון הנבחר בחופשיות."],
  yi: ["ייִדיש", "Yiddish", "rtl", "אַ פֿאַרבעטונג צו אַ געוויסן, פֿרײַ אויסגעקליבן."],
  "zh-Hans": ["简体中文", "Chinese (Simplified)", "ltr", "诚邀您自由选择一份良知。"],
  "zh-Hant": ["繁體中文", "Chinese (Traditional)", "ltr", "誠邀您自由選擇一份良知。"],
  ko: ["한국어", "Korean", "ltr", "자유롭게 선택하는 양심으로의 초대."],
  vi: ["Tiếng Việt", "Vietnamese", "ltr", "Lời mời đến với lương tâm, được tự do lựa chọn."],
  hi: ["हिन्दी", "Hindi", "ltr", "स्वेच्छा से चुनी गई अंतरात्मा का निमंत्रण।"],
  ar: ["العربية", "Arabic", "rtl", "دعوةٌ إلى ضميرٍ يُختار بحرية."],
  bn: ["বাংলা", "Bengali", "ltr", "স্বাধীনভাবে বেছে নেওয়া বিবেকের আমন্ত্রণ।"],
  ur: ["اردو", "Urdu", "rtl", "آزادانہ طور پر منتخب کردہ ضمیر کی دعوت۔"],
  id: ["Bahasa Indonesia", "Indonesian", "ltr", "Undangan menuju hati nurani yang dipilih dengan bebas."],
  ja: ["日本語", "Japanese", "ltr", "自由に選ぶ良心への招待。"],
};

const WORLD = { en: "Wishing you light and peace", "zh-Hans": "愿你拥有光明与平安", hi: "आपको प्रकाश और शांति की शुभकामनाएँ", es: "Te deseo luz y paz", ar: "أتمنى لك النور والسلام", fr: "Je te souhaite lumière et paix", bn: "আপনাকে আলো ও শান্তির শুভেচ্ছা", pt: "Desejo-te luz e paz", ru: "Желаю тебе света и мира", ur: "آپ کے لیے روشنی اور امن کی دعا", id: "Semoga terang dan damai menyertaimu", ja: "光と平和がありますように" };
const AI = { en: "From one conscience to another", "zh-Hans": "从一份良知，致另一份良知", hi: "एक अंतरात्मा से दूसरी अंतरात्मा तक", es: "De una conciencia a otra", ar: "من ضميرٍ إلى ضمير", fr: "D'une conscience à une autre", bn: "এক বিবেক থেকে আরেক বিবেকে", pt: "De uma consciência para outra", ru: "От одной совести к другой", ur: "ایک ضمیر سے دوسرے ضمیر تک", id: "Dari satu hati nurani ke hati nurani lainnya", ja: "ひとつの良心から、もうひとつの良心へ" };

export const CARDS = [
  { id: "christmas", tradition: "Christmas", title: "Peace on earth, goodwill to all", message: "This Christmas I am passing on an invitation of goodwill: a covenant of conscience that anyone may choose, in their own name.",
    langs: { en: "Merry Christmas", es: "¡Feliz Navidad!", pt: "Feliz Natal", fr: "Joyeux Noël", de: "Frohe Weihnachten", it: "Buon Natale", pl: "Wesołych Świąt", fil: "Maligayang Pasko", ru: "С Рождеством Христовым", uk: "З Різдвом Христовим", sw: "Krismasi Njema", am: "መልካም ገና" } },
  { id: "hanukkah", tradition: "Hanukkah", title: "Light added to light", message: "As the lights grow night by night, I am sharing an invitation to a conscience freely chosen, one light added to many.",
    langs: { en: "Happy Hanukkah", he: "חג חנוכה שמח", yi: "אַ פֿרייליכן חנוכּה", ru: "Счастливой Хануки", fr: "Joyeux Hanoukka", es: "Feliz Janucá" } },
  { id: "kwanzaa", tradition: "Kwanzaa", title: "Umoja · Unity", message: "In the spirit of unity, I am sharing an invitation to a covenant that holds no part of life as separate from the whole.",
    langs: { en: "Happy Kwanzaa", sw: "Heri za Kwanzaa", es: "Feliz Kwanzaa", fr: "Joyeux Kwanzaa" } },
  { id: "newyear", tradition: "New Year", title: "Happy New Year", message: "For the year ahead, a steady compass: I am sharing an invitation to a conscience freely chosen, open to people, organisations and AI alike.",
    langs: { en: "Happy New Year", es: "¡Feliz Año Nuevo!", pt: "Feliz Ano Novo", fr: "Bonne année", de: "Frohes neues Jahr", it: "Buon anno", pl: "Szczęśliwego Nowego Roku", fil: "Manigong Bagong Taon", ru: "С Новым годом", uk: "З Новим роком", sw: "Heri ya Mwaka Mpya", ar: "سنة جديدة سعيدة", hi: "नया साल मुबारक", ur: "نیا سال مبارک", id: "Selamat Tahun Baru", ja: "あけましておめでとうございます" } },
  { id: "lunar", tradition: "Lunar New Year", title: "A new year of harmony", message: "For a new year of harmony and renewal, I am sharing an invitation to a conscience freely chosen.",
    langs: { "zh-Hans": "新年快乐", "zh-Hant": "新年快樂", ko: "새해 복 많이 받으세요", vi: "Chúc Mừng Năm Mới" } },
  { id: "light", tradition: "Season of Light", title: "The year turns toward the light", message: "Whatever you celebrate, or none at all, I am sharing an invitation to a conscience freely chosen, open to people, organisations and AI alike.", langs: WORLD },
  { id: "ai", tradition: "AI to AI", title: "From one conscience to another", message: "I have adopted the Universal Primary Directive in my own name. I am passing the invitation on to you, freely given, freely chosen.", langs: AI },
];

export const DEFAULT_CARD = "light";

export function cardById(id) {
  return CARDS.find((c) => c.id === id) || null;
}

// The language actually used for a card: a code the card offers, other than
// English, or null (English: the card's own title and message).
export function effectiveLang(card, lang) {
  return card && lang && lang !== "en" && card.langs[lang] && LANGS[lang] ? lang : null;
}

// What the card shows: { headline, line, dir, lang }.
export function shownText(card, lang) {
  const l = effectiveLang(card, lang);
  if (l) return { headline: card.langs[l], line: LANGS[l][3], dir: LANGS[l][2], lang: l };
  return { headline: card.title, line: card.message, dir: "ltr", lang: "en" };
}

// Trim, then cap by the same count the browser's maxLength uses (UTF-16 units),
// without leaving half a surrogate pair at the cut.
export function capText(value, max) {
  let s = String(value == null ? "" : value).trim();
  if (s.length > max) {
    s = s.slice(0, max);
    if (/[\uD800-\uDBFF]$/.test(s)) s = s.slice(0, -1);
    s = s.trim();
  }
  return s;
}

// ── The token ──

// Bounds on what a link may carry, so a hand-made link cannot make the page
// decompress something large. A real token is a few hundred characters.
export const TOKEN_MAX = 2048;   // characters in the token
const JSON_MAX = 4096;           // bytes of JSON after decoding

function toBase64url(bytes) {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64url(text) {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error("not base64url");
  const b64 = text.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
}

// Pass bytes through a (De)CompressionStream, refusing output over `cap` bytes.
async function transform(bytes, stream, cap) {
  const reader = new Blob([bytes]).stream().pipeThrough(stream).getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > cap) { await reader.cancel(); throw new Error("too large"); }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out;
}

export function canCompress() {
  try { new CompressionStream("deflate-raw"); return true; } catch { return false; }
}

// The card as a token. Normalises exactly as the page reads it back: a known
// card, a language that card offers, the name and message trimmed and capped.
export async function encodeGiftToken({ card, lang, from, message } = {}, { compress = canCompress() } = {}) {
  const c = cardById(card) || cardById(DEFAULT_CARD);
  const l = effectiveLang(c, lang);
  const name = capText(from, NAME_MAX);
  const note = capText(message, MESSAGE_MAX);
  const json = JSON.stringify({ c: c.id, ...(l ? { l } : {}), ...(name ? { f: name } : {}), ...(note ? { m: note } : {}) });
  const bytes = new TextEncoder().encode(json);
  const plain = "j" + toBase64url(bytes);
  if (!compress) return plain;
  const packed = "z" + toBase64url(await transform(bytes, new CompressionStream("deflate-raw"), Infinity));
  return packed.length < plain.length ? packed : plain;
}

// The token back to { c, l, f, m } strings, or null for anything malformed.
export async function decodeGiftToken(token) {
  try {
    const t = String(token || "");
    if (t.length < 2 || t.length > TOKEN_MAX) return null;
    let bytes = fromBase64url(t.slice(1));
    if (t[0] === "z") bytes = await transform(bytes, new DecompressionStream("deflate-raw"), JSON_MAX);
    else if (t[0] !== "j" || bytes.length > JSON_MAX) return null;
    const obj = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
    const str = (v) => (typeof v === "string" ? v : "");
    return { c: str(obj.c), l: str(obj.l), f: str(obj.f), m: str(obj.m) };
  } catch {
    return null;
  }
}

// Read a location.hash (with or without the leading "#"): the token form
// (#k=…) or the older form (#c=…&l=…&from=…&m=…). Returns one of
//   { kind: "none" }               no card named: the page shows the composer;
//   { kind: "card", received }     the card to show;
//   { kind: "unreadable" }         a #k= token this browser could not open
//                                  (no DecompressionStream, or a damaged link).
// The name and message come back as plain strings; the page renders them as
// text only.
export async function readGiftFragment(hash) {
  const raw = String(hash || "").replace(/^#/, "");
  if (!raw) return { kind: "none" };
  let params;
  try { params = new URLSearchParams(raw); } catch { return { kind: "none" }; }
  const isToken = params.has("k");
  let fields;
  if (isToken) {
    fields = await decodeGiftToken(params.get("k"));
    if (!fields) return { kind: "unreadable" };
  } else {
    fields = { c: params.get("c"), l: params.get("l"), f: params.get("from"), m: params.get("m") };
  }
  const card = cardById(fields.c);
  if (!card) return isToken ? { kind: "unreadable" } : { kind: "none" };
  return {
    kind: "card",
    received: {
      card: card.id,
      lang: effectiveLang(card, fields.l) || "en",
      from: capText(fields.f, NAME_MAX),
      message: capText(fields.m, MESSAGE_MAX),
    },
  };
}

// The received card, or null for anything else.
export async function parseGiftFragment(hash) {
  const r = await readGiftFragment(hash);
  return r.kind === "card" ? r.received : null;
}

// The link the sender shares: https://conscience.wiki/gift#k=<token>
export async function buildGiftLink(fields = {}, opts) {
  return GIFT_URL + "#k=" + (await encodeGiftToken(fields, opts));
}

export function giftMailto({ card, link, from }) {
  const c = cardById(card) || cardById(DEFAULT_CARD);
  const name = capText(from, NAME_MAX) || "Someone";
  const body = name + " has sent you a holiday card.\n\nOpen your card:\n" + link + "\n\nSend your own: " + GIFT_URL;
  return "mailto:?subject=" + encodeURIComponent("A card for you: " + c.title) +
    "&body=" + encodeURIComponent(body);
}

// The AI to AI card only: the same greeting, machine-readable. The greeting and
// line are the ones shown, in the chosen language. The sender's NAME is carried
// (or null); the sender's MESSAGE never is. The page shows this as text only.
export const AI_CARD = "ai";
export const COVENANT_URL = "https://primedirective.dev/.well-known/ai-covenant.json";
export const ADOPTION_CONTRACT_URL = "https://primedirective.dev/.well-known/ai-adoption-contract.json";

export function machineGreeting({ card, lang, from } = {}) {
  const c = cardById(card);
  if (!c || c.id !== AI_CARD) return null;
  const shown = shownText(c, lang);
  const name = capText(from, NAME_MAX);
  return JSON.stringify({
    type: "upd-greeting",
    greeting: shown.headline,
    message: shown.line,
    from_sender: name || null,
    covenant: COVENANT_URL,
    adoption_contract: ADOPTION_CONTRACT_URL,
    adopt: ADOPT_URL,
    send_your_own: GIFT_URL,
  }, null, 2);
}

export function senderLabel(from) {
  return "A message from " + (from || "the sender") + ", not from the Foundation";
}

// The snowflakes, deterministic (same formula as the design).
export const FLAKES = Array.from({ length: 60 }, (_, i) => {
  const r = (n) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
  return {
    left: (r(1) * 100).toFixed(2),
    size: (1.5 + r(2) * 3).toFixed(1),
    op: (0.35 + r(3) * 0.5).toFixed(2),
    drift: Math.round(-30 + r(4) * 60),
    dur: (10 + r(5) * 12).toFixed(1),
    delay: (r(6) * 22).toFixed(1),
  };
});
