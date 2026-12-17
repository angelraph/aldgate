import React from "react";
import { AbsoluteFill, Audio, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, FPS, MONO, SANS, SERIF, clamp, prog, tl } from "./theme";

/** Ink background with slow drifting jade and brass light and a faint dot grid. */
export const Bg: React.FC<{ light?: number }> = ({ light = 1 }) => {
  const f = useCurrentFrame();
  const x1 = 22 + Math.sin(f / 140) * 6, y1 = 28 + Math.cos(f / 170) * 5;
  const x2 = 80 + Math.cos(f / 160) * 5, y2 = 82 + Math.sin(f / 190) * 4;
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <AbsoluteFill style={{ background: `radial-gradient(900px 700px at ${x1}% ${y1}%, rgba(14,124,102,${0.32 * light}), transparent 70%), radial-gradient(800px 600px at ${x2}% ${y2}%, rgba(217,164,65,${0.12 * light}), transparent 70%)` }} />
      <AbsoluteFill style={{ backgroundImage: "radial-gradient(rgba(246,243,236,0.07) 1.2px, transparent 1.4px)", backgroundSize: "34px 34px", backgroundPosition: `${(f * 0.15) % 34}px 0px` }} />
      <AbsoluteFill style={{ background: "radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,0.55) 100%)" }} />
    </AbsoluteFill>
  );
};

/** Karaoke captions: the current line, spoken words bright. */
export const Captions: React.FC<{ id: string; y?: number }> = ({ id, y = 1003 }) => {
  const f = useCurrentFrame();
  const s = tl(id);
  const t = (f - s.lead) / FPS;
  const i = s.caps.findIndex((c, k) => t >= c.start - 0.12 && t < (s.caps[k + 1]?.start ?? c.end + 0.6) - 0.12);
  if (i < 0) return null;
  const c = s.caps[i];
  const appear = prog(f, s.lead + (c.start - 0.12) * FPS, s.lead + (c.start + 0.12) * FPS);
  const last = i === s.caps.length - 1;
  const gone = last ? prog(f, s.lead + (c.end + 0.25) * FPS, s.lead + (c.end + 0.55) * FPS) : 0;
  return (
    <div style={{ position: "absolute", left: 0, right: 0, top: y, display: "flex", justifyContent: "center", opacity: appear * (1 - gone) }}>
      <div style={{ transform: `translateY(${(1 - appear) * 10}px)`, background: "rgba(8,15,12,0.78)", border: "1px solid rgba(246,243,236,0.10)", borderRadius: 14, padding: "10px 24px", maxWidth: 1500, fontFamily: SANS, fontSize: 36, fontWeight: 500, letterSpacing: -0.2, color: C.paper, lineHeight: 1.25, boxShadow: "0 10px 30px rgba(0,0,0,0.35)" }}>
        {c.words.map((w, k) => (
          <span key={k} style={{ opacity: t >= w.t - 0.03 ? 1 : 0.42, transition: "none" }}>{w.s}{k < c.words.length - 1 ? " " : ""}</span>
        ))}
      </div>
    </div>
  );
};

/** Scene voice. */
export const Voice: React.FC<{ id: string }> = ({ id }) => (
  <Sequence from={tl(id).lead} layout="none">
    <Audio src={staticFile(`voice/${id}.mp3`)} />
  </Sequence>
);

export const Sfx: React.FC<{ at: number; src: string; volume?: number }> = ({ at, src, volume = 0.5 }) => (
  <Sequence from={Math.max(0, Math.round(at))} durationInFrames={30} layout="none">
    <Audio src={staticFile(src)} volume={volume} />
  </Sequence>
);

/** Chapter tag in the top left. */
export const Chapter: React.FC<{ n?: string; title: string; x?: number; y?: number }> = ({ n, title, x = 240, y = 28 }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - 4, fps, config: { damping: 18, stiffness: 120 } });
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `translateX(${(1 - p) * -40}px)`, opacity: interpolate(p, [0, 1], [0, 1], clamp), display: "flex", alignItems: "center", gap: 14, fontFamily: SANS }}>
      {n && <span style={{ fontFamily: MONO, fontSize: 20, color: C.brass, letterSpacing: 2 }}>{n}</span>}
      <span style={{ fontSize: 24, fontWeight: 600, color: C.paper, letterSpacing: -0.2 }}>{title}</span>
    </div>
  );
};

/** The Aldgate mark, drawn as it builds: dots gather into a ring, the ring closes, the gate rises. p = 0..1 */
export const Mark: React.FC<{ p: number; size?: number; glow?: number }> = ({ p, size = 300, glow = 1 }) => {
  const R = 120, cx = 200, cy = 196;
  const angles = [270, 210, 330, 150, 30];
  const scatter = [[-260, -180], [-340, 60], [320, -140], [-200, 260], [300, 240]];
  const arcLen = 2 * Math.PI * R * (310 / 360);
  const ringP = Math.min(1, Math.max(0, (p - 0.25) / 0.4));
  const gateP = Math.min(1, Math.max(0, (p - 0.55) / 0.35));
  const pt = (a: number, r = R) => [cx + r * Math.cos((a * Math.PI) / 180), cy + r * Math.sin((a * Math.PI) / 180)];
  const [sx, sy] = pt(115), [ex, ey] = pt(65);
  return (
    <svg width={size} height={size} viewBox="0 0 400 400" style={{ overflow: "visible" }}>
      <defs>
        <radialGradient id="ball" cx="35%" cy="30%" r="75%"><stop offset="0" stopColor="#3FE0B5" /><stop offset="0.55" stopColor="#14A07F" /><stop offset="1" stopColor="#0A5E4D" /></radialGradient>
        <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#17A383" /><stop offset="1" stopColor="#0B6B57" /></linearGradient>
        <linearGradient id="gate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#F6CF73" /><stop offset="1" stopColor="#C98B26" /></linearGradient>
        <filter id="blur"><feGaussianBlur stdDeviation="10" /></filter>
      </defs>
      <ellipse cx={cx} cy={cy + 132} rx={70} ry={10} fill={C.brassHi} opacity={0.55 * gateP * glow} filter="url(#blur)" />
      <path d={`M ${sx} ${sy} A ${R} ${R} 0 1 1 ${ex} ${ey}`} fill="none" stroke="url(#ring)" strokeWidth={30} strokeLinecap="round"
        strokeDasharray={arcLen} strokeDashoffset={arcLen * (1 - ringP)} />
      {angles.map((a, i) => {
        const [tx, ty] = pt(a);
        const local = Math.min(1, Math.max(0, (p - i * 0.04) / 0.35));
        const e = 1 - Math.pow(1 - local, 3);
        const x = tx + scatter[i][0] * (1 - e), y = ty + scatter[i][1] * (1 - e);
        return <circle key={i} cx={x} cy={y} r={31 * (0.4 + 0.6 * e)} fill="url(#ball)" opacity={Math.min(1, local * 3)} stroke={C.ink} strokeWidth={6} />;
      })}
      <g opacity={Math.min(1, gateP * 2)} transform={`translate(0 ${(1 - gateP) * 40})`}>
        <path d={`M 164 ${cy + 128} L 164 ${cy + 72} A 36 36 0 0 1 236 ${cy + 72} L 236 ${cy + 128}`} fill="none" stroke="url(#gate)" strokeWidth={24}
          strokeDasharray={260} strokeDashoffset={260 * (1 - gateP)} />
      </g>
    </svg>
  );
};

export const Tag: React.FC<{ children: React.ReactNode; color?: string }> = ({ children, color = C.brass }) => (
  <span style={{ fontFamily: MONO, fontSize: 22, letterSpacing: 3, textTransform: "uppercase", color }}>{children}</span>
);

export const Serif: React.FC<{ children: React.ReactNode; style?: React.CSSProperties }> = ({ children, style }) => (
  <span style={{ fontFamily: SERIF, fontStyle: "italic", fontWeight: 400, ...style }}>{children}</span>
);
