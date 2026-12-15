// Static-rendered visuals with CSS motion only, so they cost no JavaScript.
// DotMap: Stripe's dot-matrix globe idea, drawn as the Indonesian archipelago.
// HashTicker: a marquee of the real payment hashes from the testnet run.
// GateBurst: light rays out of the brass gate, for the moment a pot settles.

import { evidence } from "@/lib/evidence";

type Isle = [cx: number, cy: number, rx: number, ry: number, rotDeg: number];
const ISLES: Isle[] = [
  [101.2, -0.2, 9.2, 2.2, -42], // Sumatra
  [110.2, -7.3, 6.6, 0.95, -6], // Java
  [117.6, -8.6, 3.4, 0.55, 0], // Bali, Lombok, Sumbawa
  [122.2, -8.9, 3.2, 0.55, -8], // Flores to Timor
  [124.6, -9.7, 1.8, 0.6, 30], // Timor
  [114.0, 0.6, 5.0, 4.2, 0], // Kalimantan
  [120.2, -2.2, 1.1, 3.2, 0], // Sulawesi spine
  [122.4, -4.2, 1.5, 1.0, 20], // Sulawesi SE arm
  [123.0, 0.8, 3.0, 0.55, 0], // Sulawesi N arm
  [127.9, -3.2, 1.6, 0.7, 0], // Seram, Ambon
  [127.8, 0.9, 0.7, 1.4, 0], // Halmahera
  [137.8, -4.4, 5.2, 2.4, 8], // Papua
  [133.4, -1.6, 1.6, 0.9, 0], // Bird's Head
];

const CITIES: [string, number, number][] = [
  ["Medan", 98.7, 3.6],
  ["Padang", 100.4, -0.95],
  ["Jakarta", 106.8, -6.2],
  ["Surabaya", 112.7, -7.25],
  ["Malang", 112.6, -7.98],
  ["Denpasar", 115.2, -8.65],
  ["Balikpapan", 116.8, -1.2],
  ["Makassar", 119.4, -5.1],
  ["Manado", 124.8, 1.5],
  ["Jayapura", 140.7, -2.5],
];

const LON0 = 94, LAT0 = 7, S = 20;
const px = (lon: number, lat: number) => [(lon - LON0) * S, (LAT0 - lat) * S] as const;

function inside(lon: number, lat: number) {
  for (const [cx, cy, rx, ry, rot] of ISLES) {
    const a = (rot * Math.PI) / 180;
    const dx = lon - cx, dy = lat - cy;
    const u = dx * Math.cos(a) + dy * Math.sin(a);
    const v = -dx * Math.sin(a) + dy * Math.cos(a);
    if ((u * u) / (rx * rx) + (v * v) / (ry * ry) <= 1) return true;
  }
  return false;
}

const DOTS: [number, number][] = (() => {
  const out: [number, number][] = [];
  for (let lat = 6.5; lat >= -11; lat -= 0.5) for (let lon = 94.5; lon <= 141.5; lon += 0.5) if (inside(lon, lat)) out.push([lon, lat]);
  return out;
})();

// About a thousand dots drawn as three paths of zero-length round-capped
// strokes, in three brightness bands. Keeps the page HTML small.
const DOT_PATHS: string[] = (() => {
  const bands = ["", "", ""];
  DOTS.forEach(([lon, lat], i) => {
    const [x, y] = px(lon, lat);
    const band = Math.abs(Math.round(Math.sin(i * 1.7) * 1.4)) % 3;
    bands[band] += `M${x.toFixed(0)} ${y.toFixed(0)}h0`;
  });
  return bands;
})();

export function DotMap({ className = "" }: { className?: string }) {
  return (
    <svg viewBox={`0 0 ${49.5 * S} ${18 * S}`} className={className} aria-hidden>
      {DOT_PATHS.map((d, i) => (
        <path key={i} d={d} stroke="#12b886" strokeWidth={5.2} strokeLinecap="round" opacity={[0.28, 0.42, 0.58][i]} />
      ))}
      {CITIES.map(([name, lon, lat], i) => {
        const [x, y] = px(lon, lat);
        return (
          <g key={name}>
            <circle cx={x} cy={y} r={6} fill="#d9a441" style={{ transformOrigin: `${x}px ${y}px`, animation: `ping-soft 2.6s ${i * 0.37}s ease-out infinite` }} />
            <circle cx={x} cy={y} r={4.2} fill="#f1c766" />
            <text x={name === "Jayapura" ? x - 64 : x + 9} y={y - 7} fontSize="12" fill="rgba(255,255,255,.55)" fontFamily="var(--font-mono)">{name}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function HashTicker({ dark = true }: { dark?: boolean }) {
  const rows = evidence.ledger.events
    .filter((e) => ["share_locked", "share_settled", "share_refunded"].includes(e.type))
    .map((e) => ({ t: e.type, h: (e.payload as { paymentHash?: string }).paymentHash ?? e.hash, at: e.at.slice(11, 19) }));
  const items = [...rows, ...rows];
  const label = (t: string) => (t === "share_locked" ? ["TERKUNCI", "#12b886"] : t === "share_settled" ? ["LUNAS", "#d9a441"] : ["KEMBALI", "#d64545"]);
  return (
    <div className={`fade-mask-x overflow-hidden border-y py-3 ${dark ? "border-white/10" : "border-line"}`}>
      <div className="flex w-max animate-marquee gap-10 whitespace-nowrap">
        {items.map((r, i) => {
          const [l, c] = label(r.t);
          return (
            <span key={i} className="hash flex items-center gap-3 text-[12px]">
              <span className="h-1.5 w-1.5 rounded-full" style={{ background: c }} />
              <span style={{ color: c }} className="font-semibold">{l}</span>
              <span className={dark ? "text-white/45" : "text-muted"}>{r.h.slice(0, 18)}…{r.h.slice(-6)}</span>
              <span className={dark ? "text-white/25" : "text-muted/60"}>{r.at} UTC</span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

export function GateBurst({ className = "" }: { className?: string }) {
  const rays = 64;
  return (
    <svg viewBox="-300 -300 600 320" className={className} aria-hidden>
      <defs>
        <radialGradient id="gb" cx="0" cy="0" r="300" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff1c8" />
          <stop offset=".35" stopColor="#d9a441" />
          <stop offset="1" stopColor="#12b886" stopOpacity="0" />
        </radialGradient>
      </defs>
      {Array.from({ length: rays }, (_, i) => {
        const a = Math.PI + (i / (rays - 1)) * Math.PI;
        const len = 160 + ((i * 53) % 120);
        const x = Math.cos(a) * len, y = Math.sin(a) * len;
        return (
          <g key={i}>
            <line x1="0" y1="0" x2={x} y2={y} stroke="url(#gb)" strokeWidth="1.1" strokeDasharray="40 80"
              style={{ animation: `ray ${2.4 + (i % 5) * 0.35}s ${(i * 0.13) % 2.4}s linear infinite` }} />
            <circle cx={x} cy={y} r="2" fill="#fff1c8" opacity=".7" />
          </g>
        );
      })}
    </svg>
  );
}
