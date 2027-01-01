// The seven gift-card illustrations, ported from the design (CardArt.dc.html).
// Decorative only: aria-hidden, no text.

const CANDLE_XS = [40, 55, 70, 85, 100, 115, 130, 145, 160];
const KINARA_FILLS = ["#b3261e", "#b3261e", "#b3261e", "#111111", "#2e7d32", "#2e7d32", "#2e7d32"];
const NY_GOLD = "#d4a853", NY_CREAM = "#f5efe2";
// [x, y, ray length, colour, delay in seconds, rays]
const NY_BURSTS = [
  [100, 56, 30, NY_GOLD, 0.0, 16],
  [44, 46, 17, NY_CREAM, 1.3, 12],
  [158, 40, 19, NY_GOLD, 2.0, 12],
  [62, 84, 13, NY_GOLD, 2.9, 10],
  [146, 82, 14, NY_CREAM, 3.5, 10],
];
const NY_STARS = [[18, 20, 1.2], [184, 18, 1.2], [30, 104, 1], [176, 110, 1], [120, 14, 1]];
const f1 = (n) => Number(n.toFixed(1));

function Compass({ cx, cy }) {
  return (
    <>
      <circle cx={cx} cy={cy} r="12" fill="none" stroke="#d4a853" strokeWidth="1.2" />
      <path d={`M${cx} ${cy - 21} L${cx + 3} ${cy - 3} L${cx + 12} ${cy} L${cx + 3} ${cy + 3} L${cx} ${cy + 12} L${cx - 3} ${cy + 3} L${cx - 12} ${cy} L${cx - 3} ${cy - 3} Z`} fill="#d4a853" />
    </>
  );
}

function Art({ kind }) {
  if (kind === "christmas") return (
    <>
      <polygon points="100,20 138,72 120,72 150,112 50,112 80,72 62,72" fill="none" stroke="#d4a853" strokeWidth="3" strokeLinejoin="round" />
      <rect x="92" y="112" width="16" height="16" fill="none" stroke="#d4a853" strokeWidth="3" />
      <circle cx="88" cy="62" r="3" fill="#f5efe2" />
      <circle cx="112" cy="88" r="3" fill="#f5efe2" />
      <circle cx="80" cy="100" r="3" fill="#f5efe2" />
      <circle cx="122" cy="102" r="3" fill="#f5efe2" />
      <Compass cx={40} cy={32} />
      <circle cx="160" cy="34" r="2" fill="#f5efe2" />
      <circle cx="170" cy="70" r="2" fill="#f5efe2" />
    </>
  );
  if (kind === "hanukkah") return (
    <>
      <line x1="36" y1="100" x2="164" y2="100" stroke="#d4a853" strokeWidth="3" />
      <line x1="100" y1="100" x2="100" y2="128" stroke="#d4a853" strokeWidth="3" />
      <line x1="78" y1="128" x2="122" y2="128" stroke="#d4a853" strokeWidth="3" />
      {CANDLE_XS.map((x) => (
        <g key={x}>
          <line x1={x} y1={x === 100 ? 56 : 70} x2={x} y2="100" stroke="#f5efe2" strokeWidth="4" />
          <ellipse cx={x} cy={x === 100 ? 48 : 62} rx="3" ry="6" fill="#d4a853" />
        </g>
      ))}
    </>
  );
  if (kind === "kwanzaa") return (
    <>
      <rect x="44" y="100" width="112" height="10" rx="3" fill="none" stroke="#d4a853" strokeWidth="3" />
      <line x1="100" y1="110" x2="100" y2="126" stroke="#d4a853" strokeWidth="3" />
      <line x1="80" y1="126" x2="120" y2="126" stroke="#d4a853" strokeWidth="3" />
      {KINARA_FILLS.map((fill, i) => (
        <g key={i}>
          <rect x={52 + i * 14} y="62" width="9" height="38" fill={fill} stroke="#f5efe2" strokeWidth="1" />
          <ellipse cx={56.5 + i * 14} cy="54" rx="3" ry="6" fill="#d4a853" />
        </g>
      ))}
    </>
  );
  if (kind === "lunar") return (
    <>
      <line x1="20" y1="18" x2="180" y2="18" stroke="#d4a853" strokeWidth="2" />
      <line x1="70" y1="18" x2="70" y2="36" stroke="#d4a853" strokeWidth="2" />
      <line x1="130" y1="18" x2="130" y2="44" stroke="#d4a853" strokeWidth="2" />
      <ellipse cx="70" cy="70" rx="28" ry="32" fill="#a8322a" stroke="#d4a853" strokeWidth="3" />
      <ellipse cx="130" cy="78" rx="28" ry="32" fill="#a8322a" stroke="#d4a853" strokeWidth="3" />
      <line x1="70" y1="38" x2="70" y2="102" stroke="#d4a853" strokeWidth="1.5" />
      <line x1="130" y1="46" x2="130" y2="110" stroke="#d4a853" strokeWidth="1.5" />
      <rect x="60" y="34" width="20" height="6" fill="#d4a853" />
      <rect x="60" y="100" width="20" height="6" fill="#d4a853" />
      <rect x="120" y="42" width="20" height="6" fill="#d4a853" />
      <rect x="120" y="108" width="20" height="6" fill="#d4a853" />
      <line x1="70" y1="106" x2="70" y2="124" stroke="#d4a853" strokeWidth="2" />
      <line x1="130" y1="114" x2="130" y2="132" stroke="#d4a853" strokeWidth="2" />
    </>
  );
  if (kind === "ai") return (
    <>
      <path d="M56 66 Q100 22 144 66" fill="none" stroke="#f5efe2" strokeWidth="1.6" strokeLinecap="round" strokeDasharray="1 6" />
      <path d="M56 98 Q100 124 144 98" fill="none" stroke="#d4a853" strokeWidth="1" strokeLinecap="round" strokeDasharray="1 6" opacity="0.7" />
      <Compass cx={52} cy={86} />
      <Compass cx={148} cy={86} />
      <circle cx="100" cy="44" r="2.2" fill="#f5efe2" />
      <circle cx="24" cy="30" r="1.3" fill="#f5efe2" opacity="0.7" />
      <circle cx="176" cy="28" r="1.3" fill="#f5efe2" opacity="0.7" />
      <circle cx="18" cy="122" r="1.1" fill="#f5efe2" opacity="0.5" />
      <circle cx="184" cy="120" r="1.1" fill="#f5efe2" opacity="0.5" />
    </>
  );
  if (kind === "newyear") return (
    <>
      {NY_STARS.map(([x, y, r]) => <circle key={`s${x}`} cx={x} cy={y} r={r} fill={NY_CREAM} opacity="0.6" />)}
      <line x1="24" y1="138" x2="176" y2="138" stroke={NY_GOLD} strokeWidth="2" />
      {NY_BURSTS.map(([x, y, r, c, d, n]) => (
        <g key={`b${x}`}>
          <line className="ny-trail" style={{ "--d": `${d}s` }} x1={x} y1="138" x2={x} y2={f1(y + r * 0.4)} stroke={NY_CREAM} strokeWidth="1" strokeLinecap="round" opacity="0.7" />
          <g className="ny-burst" style={{ "--d": `${d}s` }}>
            {Array.from({ length: n }, (_, i) => {
              const a = (i / n) * Math.PI * 2, cos = Math.cos(a), sin = Math.sin(a);
              return (
                <g key={i}>
                  <line x1={f1(x + cos * r * 0.35)} y1={f1(y + sin * r * 0.35)} x2={f1(x + cos * r)} y2={f1(y + sin * r)} stroke={c} strokeWidth="1.6" strokeLinecap="round" />
                  <circle cx={f1(x + cos * (r + 3))} cy={f1(y + sin * (r + 3))} r="1.1" fill={c} />
                </g>
              );
            })}
          </g>
        </g>
      ))}
      <g className="ny-compass">
        <circle className="ny-halo" cx="100" cy="58" r="25" fill={NY_GOLD} />
        <circle cx="100" cy="58" r="15" fill="#0f1a2e" stroke={NY_GOLD} strokeWidth="1.2" />
        <path d="M100 31.8 L103.8 54.3 L115 58 L103.8 61.8 L100 73 L96.3 61.8 L85 58 L96.3 54.3 Z" fill={NY_GOLD} />
      </g>
    </>
  );
  // "light", the default
  return (
    <>
      <line x1="24" y1="112" x2="176" y2="112" stroke="#d4a853" strokeWidth="3" />
      <path d="M66 112 A34 34 0 0 1 134 112" fill="none" stroke="#d4a853" strokeWidth="3" />
      <line x1="100" y1="66" x2="100" y2="48" stroke="#f5efe2" strokeWidth="3" strokeLinecap="round" />
      <line x1="70" y1="78" x2="58" y2="64" stroke="#f5efe2" strokeWidth="3" strokeLinecap="round" />
      <line x1="130" y1="78" x2="142" y2="64" stroke="#f5efe2" strokeWidth="3" strokeLinecap="round" />
      <line x1="56" y1="100" x2="40" y2="94" stroke="#f5efe2" strokeWidth="3" strokeLinecap="round" />
      <line x1="144" y1="100" x2="160" y2="94" stroke="#f5efe2" strokeWidth="3" strokeLinecap="round" />
      <Compass cx={100} cy={38} />
    </>
  );
}

export default function GiftCardArt({ kind, h }) {
  return (
    <div className="gift-art" style={{ height: `${h}px` }}>
      <svg viewBox="0 0 200 150" aria-hidden="true" focusable="false">
        <Art kind={kind} />
      </svg>
    </div>
  );
}
