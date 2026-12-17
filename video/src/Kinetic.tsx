import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Bg, Captions, Chapter, Mark, Serif, Tag, Voice } from "./common";
import { C, MONO, SANS, at, clamp, ease, easeInOut, prog, tl, window01 } from "./theme";

const Rise: React.FC<{ from: number; children: React.ReactNode; dy?: number; style?: React.CSSProperties }> = ({ from, children, dy = 30, style }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const p = spring({ frame: f - from, fps, config: { damping: 22, stiffness: 110 } });
  return <div style={{ opacity: interpolate(p, [0, 0.6], [0, 1], clamp), transform: `translateY(${(1 - p) * dy}px)`, ...style }}>{children}</div>;
};

/* ---------------- intro ---------------- */
export const Intro: React.FC = () => {
  const f = useCurrentFrame();
  const s = tl("intro");
  const p = prog(f, 4, 78, (x) => x);
  const word = "Aldgate";
  const out = prog(f, s.frames - 16, s.frames);
  return (
    <AbsoluteFill>
      <Bg light={0.6 + 0.4 * prog(f, 0, 60)} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", transform: `scale(${1 + f * 0.0006})`, opacity: 1 - out * 0.2 }}>
        <div style={{ marginTop: -150 }}><Mark p={p} size={330} /></div>
        <div style={{ display: "flex", marginTop: -36, fontFamily: SANS, fontWeight: 800, fontSize: 132, letterSpacing: -4, color: C.paper }}>
          {word.split("").map((ch, i) => {
            const q = prog(f, 52 + i * 3, 72 + i * 3);
            return <span key={i} style={{ display: "inline-block", opacity: q, transform: `translateY(${(1 - q) * 50}px)`, filter: `blur(${(1 - q) * 6}px)` }}>{ch}</span>;
          })}
        </div>
        <div style={{ marginTop: 10, fontSize: 52, color: C.paper, opacity: prog(f, at("intro", "Save"), at("intro", "Save") + 14), transform: `translateY(${(1 - prog(f, at("intro", "Save"), at("intro", "Save") + 18)) * 16}px)` }}>
          <Serif>Save together. </Serif>
          <Serif style={{ color: C.brassHi, opacity: prog(f, at("intro", "nobody"), at("intro", "nobody") + 10) }}>Nobody holds the pot.</Serif>
        </div>
        <div style={{ marginTop: 34, opacity: prog(f, 90, 110) * 0.9 }}><Tag color="rgba(246,243,236,0.55)">Arisan on Fiber Network · Nervos CKB</Tag></div>
      </AbsoluteFill>
      <Voice id="intro" />
    </AbsoluteFill>
  );
};

/* ---------------- problem ---------------- */
const MEMBERS = ["Ani", "Budi", "Citra", "Dewi", "Eko", "Sari"];
const Avatar: React.FC<{ name: string; x: number; y: number; glow?: number; dim?: number; red?: boolean; size?: number }> = ({ name, x, y, glow = 0, dim = 0, red, size = 96 }) => (
  <div style={{ position: "absolute", left: x - size / 2, top: y - size / 2, width: size, height: size, borderRadius: "50%", background: red ? C.red : `linear-gradient(145deg, #17A383, ${C.jade})`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: SANS, fontWeight: 700, fontSize: size * 0.3, color: C.paper, boxShadow: `0 0 0 ${4 + glow * 10}px rgba(217,164,65,${0.15 + glow * 0.5}), 0 12px 30px rgba(0,0,0,0.35)`, opacity: 1 - dim * 0.65 }}>
    {name}
  </div>
);
const Coin: React.FC<{ x: number; y: number; o?: number; s?: number; color?: string }> = ({ x, y, o = 1, s = 30, color = C.brass }) => (
  <div style={{ position: "absolute", left: x - s / 2, top: y - s / 2, width: s, height: s, borderRadius: "50%", background: `radial-gradient(circle at 35% 30%, ${C.brassHi}, ${color})`, boxShadow: "0 4px 10px rgba(0,0,0,0.4)", opacity: o }} />
);

export const Problem: React.FC = () => {
  const f = useCurrentFrame();
  const s = tl("problem");
  const b1 = 0, b2 = at("problem", "Everyone pays"), b3 = at("problem", "It runs on trust"), b4 = at("problem", "In 2025");
  const breaks = at("problem", "breaks");
  const end = s.frames;
  // b1: the number
  const count = Math.round(40 * prog(f, 18, 70, easeInOut));
  // ring
  const cx = 960, cy = 470, R = 280;
  const pos = (i: number) => [cx + R * Math.cos(((i * 60 - 90) * Math.PI) / 180), cy + R * Math.sin(((i * 60 - 90) * Math.PI) / 180)];
  const ringO = window01(f, b2, b4 + 6, 14);
  const pay = prog(f, b2 + 20, b2 + 60, easeInOut);
  const take = prog(f, b2 + 75, b2 + 110, easeInOut);
  const winner = 5;
  const trust = prog(f, b3, b3 + 20);
  const crack = prog(f, breaks, breaks + 12);
  const shake = f > breaks && f < breaks + 24 ? Math.sin(f * 2.2) * 9 * (1 - (f - breaks) / 24) : 0;
  return (
    <AbsoluteFill>
      <Bg />
      <Chapter title="The problem" x={120} />
      {/* beat 1 */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: window01(f, b1, b2 + 4, 12) }}>
        <Tag>Indonesia</Tag>
        <div style={{ fontFamily: SANS, fontWeight: 900, fontSize: 220, letterSpacing: -9, color: C.paper, lineHeight: 1, marginTop: 20 }}>
          ~{count}<span style={{ color: C.brassHi }}> million</span>
        </div>
        <div style={{ fontSize: 50, color: C.mist, marginTop: 20, fontFamily: SANS }}>people have saved in an <Serif style={{ color: C.brassHi }}>arisan</Serif></div>
        <div style={{ marginTop: 40, fontFamily: MONO, fontSize: 20, color: "rgba(246,243,236,0.45)" }}>22% of adults · Financial Inclusion Insights 2016</div>
      </AbsoluteFill>
      {/* beats 2 and 3: the circle and its weak point */}
      <AbsoluteFill style={{ opacity: ringO, transform: `translateX(${shake}px)` }}>
        <svg width={1920} height={1080} style={{ position: "absolute" }}>
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="rgba(246,243,236,0.12)" strokeWidth={2} strokeDasharray="6 10" />
        </svg>
        {MEMBERS.map((m, i) => {
          const [x, y] = pos(i);
          return <Avatar key={m} name={m} x={x} y={y} glow={i === winner ? take * (1 - trust) : 0} />;
        })}
        {/* coins: members -> middle -> winner (beat 2); in beat 3 they stay in the middle with the treasurer */}
        {MEMBERS.map((m, i) => {
          if (i === winner) return null;
          const [x, y] = pos(i);
          const [wx, wy] = pos(winner);
          const mx = cx + (i - 2) * 8, my = cy + (i % 2) * 6;
          const tx = trust > 0 ? mx : mx + (wx - mx) * take;
          const ty = trust > 0 ? my : my + (wy - my) * take;
          const px = x + (tx - x) * (trust > 0 ? 1 : pay), py = y + (ty - y) * (trust > 0 ? 1 : pay);
          return <Coin key={m} x={px} y={py} o={prog(f, b2 + 10, b2 + 20)} />;
        })}
        <div style={{ position: "absolute", left: cx - 110, top: cy - 110, width: 220, height: 220, borderRadius: "50%", border: `3px solid ${crack > 0 ? C.red : C.brass}`, background: crack > 0 ? "rgba(214,69,69,0.16)" : "rgba(217,164,65,0.08)", opacity: trust, transform: `scale(${0.7 + 0.3 * trust})`, display: "flex", alignItems: "flex-end", justifyContent: "center", paddingBottom: 26, fontFamily: SANS, fontWeight: 700, fontSize: 26, color: crack > 0 ? "#FF8A80" : C.brassHi }}>
          Treasurer
        </div>
        <div style={{ position: "absolute", top: 860, left: 0, right: 0, textAlign: "center", fontFamily: SANS, fontSize: 46, fontWeight: 600, color: C.paper }}>
          <span style={{ opacity: window01(f, b2 + 8, b3 + 4, 10) }}>Each round, one member takes the whole pot.</span>
        </div>
        <div style={{ position: "absolute", top: 860, left: 0, right: 0, textAlign: "center", fontFamily: SANS, fontSize: 46, fontWeight: 600, color: C.paper, opacity: window01(f, b3 + 6, b4 + 6, 10) }}>
          It breaks in one place: <span style={{ color: crack > 0 ? "#FF8A80" : C.paper }}>the person holding the money.</span>
        </div>
      </AbsoluteFill>
      {/* beat 4: the cases */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: window01(f, b4, end + 20, 12) }}>
        <Tag>Arisan fraud · police reports in 2025</Tag>
        <div style={{ display: "flex", gap: 36, marginTop: 44 }}>
          {[["Malang", "Rp6 bn", "about 350 victims"], ["Jakarta", "~Rp30 bn", "about 130 victims"], ["Kediri", "Rp5 bn", "reported to police"]].map(([city, amt, who], i) => (
            <Rise key={city} from={b4 + 10 + i * 9} dy={60}>
              <div style={{ width: 440, padding: "34px 36px", borderRadius: 22, background: "rgba(246,243,236,0.05)", border: "1px solid rgba(246,243,236,0.12)", fontFamily: SANS }}>
                <div style={{ fontSize: 28, color: C.mist, fontWeight: 600 }}>{city}</div>
                <div style={{ fontSize: 80, fontWeight: 800, color: "#FF8A80", letterSpacing: -3, marginTop: 8, whiteSpace: "nowrap" }}>{amt}</div>
                <div style={{ fontSize: 24, color: "rgba(246,243,236,0.55)", marginTop: 6 }}>{who}</div>
              </div>
            </Rise>
          ))}
        </div>
        <Rise from={at("problem", "taken by")} style={{ marginTop: 56 }}>
          <div style={{ fontSize: 50, color: C.paper, fontFamily: SANS, fontWeight: 600 }}>Taken by the people <Serif style={{ color: C.brassHi }}>who held the pot.</Serif></div>
        </Rise>
      </AbsoluteFill>
      <Captions id="problem" />
      <Voice id="problem" />
    </AbsoluteFill>
  );
};

/* ---------------- idea ---------------- */
const Lock: React.FC<{ x: number; y: number; closed: number; o?: number; color?: string }> = ({ x, y, closed, o = 1, color = C.brass }) => (
  <svg width={56} height={64} viewBox="0 0 28 32" style={{ position: "absolute", left: x - 28, top: y - 34, opacity: o, overflow: "visible" }}>
    <path d={`M7 14 V9 a7 7 0 0 1 14 0 V${14 - (1 - closed) * 6}`} fill="none" stroke={color} strokeWidth={3.2} transform={`translate(${(1 - closed) * 7} ${-(1 - closed) * 3})`} />
    <rect x={3} y={13} width={22} height={17} rx={4} fill={color} />
    <circle cx={14} cy={21} r={2.6} fill={C.ink} />
  </svg>
);

export const Idea: React.FC = () => {
  const f = useCurrentFrame();
  const s = tl("idea");
  const a0 = 0, a1 = at("idea", "Every share"), a2 = at("idea", "The shares stay"), a3 = at("idea", "and then they settle"), a4 = at("idea", "If the round"), a5 = at("idea", "every share goes back"), a6 = at("idea", "Not to the treasurer");
  const payers = [{ n: "Ani", y: 330 }, { n: "Budi", y: 530 }, { n: "Citra", y: 730 }];
  const PX = 380, LX = 1060, RX = 1530, RY = 530;
  const diagO = window01(f, a1 - 4, a6 + 8, 14);
  const refundPhase = f >= a4;
  return (
    <AbsoluteFill>
      <Bg />
      <Chapter title="The idea" x={120} />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: window01(f, a0, a1 + 4, 12) }}>
        <div style={{ fontFamily: SANS, fontSize: 92, fontWeight: 800, color: C.paper, letterSpacing: -3, textAlign: "center", lineHeight: 1.08 }}>
          Keep the arisan.<br /><Serif style={{ color: C.brassHi, fontSize: 104 }}>Remove the one dangerous part.</Serif>
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ opacity: diagO }}>
        <svg width={1920} height={1080} style={{ position: "absolute" }}>
          {payers.map((p) => (
            <path key={p.n} d={`M ${PX + 60} ${p.y} C ${PX + 360} ${p.y}, ${LX - 260} ${p.y}, ${LX - 40} ${p.y} M ${LX + 40} ${p.y} C ${LX + 220} ${p.y}, ${RX - 220} ${RY}, ${RX - 70} ${RY}`} fill="none" stroke="rgba(246,243,236,0.16)" strokeWidth={3} strokeDasharray="2 10" strokeLinecap="round" />
          ))}
        </svg>
        {payers.map((p, i) => <Avatar key={p.n} name={p.n} x={PX} y={p.y} size={110} dim={refundPhase && i === 2 ? 1 : 0} />)}
        <Avatar name="Sari" x={RX} y={RY} size={150} glow={f >= a3 && f < a4 ? prog(f, a3 + 20, a3 + 34) : 0} />
        <div style={{ position: "absolute", left: RX - 160, top: RY + 92, width: 320, textAlign: "center", fontFamily: SANS, fontSize: 24, color: C.dim }}>this round's recipient</div>
        {payers.map((p, i) => {
          // forward run (a1..a4), then refund run (a4..)
          let x: number, y: number, o = 1, closed = 0, lockO = 0;
          if (!refundPhase) {
            const go = prog(f, a1 + 16 + i * 16, a1 + 46 + i * 16, easeInOut);
            closed = prog(f, a1 + 46 + i * 16, a1 + 54 + i * 16);
            const rel = prog(f, a3 + 4, a3 + 12);
            const fly = prog(f, a3 + 12, a3 + 34, easeInOut);
            x = PX + (LX - PX) * go + (RX - LX) * fly;
            y = p.y + (RY - p.y) * fly;
            closed = closed * (1 - rel);
            lockO = prog(f, a1 + 10, a1 + 20) * (1 - fly);
            o = prog(f, a1 + 12 + i * 16, a1 + 18 + i * 16) * (1 - prog(f, a3 + 30, a3 + 38));
          } else {
            const paid = i < 2;
            const go = paid ? prog(f, a4 + 6 + i * 10, a4 + 34 + i * 10, easeInOut) : 0;
            const back = prog(f, a5 + 4, a5 + 30, easeInOut);
            closed = paid ? prog(f, a4 + 34 + i * 10, a4 + 40 + i * 10) * (1 - prog(f, a5, a5 + 6)) : 0;
            x = PX + (LX - PX) * go * (1 - back);
            y = p.y;
            o = paid ? prog(f, a4, a4 + 8) * (1 - prog(f, a5 + 24, a5 + 34)) : 0;
            lockO = paid ? 1 : 0.35;
          }
          return (
            <React.Fragment key={p.n}>
              <Lock x={LX} y={p.y} closed={closed} o={lockO} color={refundPhase && i === 2 ? "rgba(246,243,236,0.4)" : C.brass} />
              <Coin x={x} y={y} o={o} s={36} />
            </React.Fragment>
          );
        })}
        {refundPhase && <div style={{ position: "absolute", left: PX - 100, top: 730 + 66, width: 200, textAlign: "center", fontFamily: SANS, fontSize: 24, color: "#FF8A80", opacity: prog(f, a4 + 10, a4 + 20) }}>did not pay</div>}
        {/* captions on the diagram */}
        <div style={{ position: "absolute", top: 120, left: 0, right: 0, textAlign: "center", fontFamily: SANS, fontSize: 44, fontWeight: 600, color: C.paper }}>
          <div style={{ position: "absolute", left: 0, right: 0, opacity: window01(f, a1, a2 + 4, 10) }}>Each share is a <span style={{ color: C.brassHi }}>Fiber hold invoice</span> that can only pay Sari</div>
          <div style={{ position: "absolute", left: 0, right: 0, opacity: window01(f, a2, a4 + 4, 10) }}>
            {f < a3 + 12 ? <>Locked until <span style={{ color: C.brassHi }}>everyone</span> has paid</> : <>All shares <span style={{ color: C.jadeHi }}>settle together</span></>}
          </div>
          <div style={{ position: "absolute", left: 0, right: 0, opacity: window01(f, a4, a6 + 6, 10) }}>
            {f < a5 + 10 ? <>The round falls short…</> : <>Every share goes <span style={{ color: C.jadeHi }}>back to whoever paid it</span></>}
          </div>
        </div>
        <div style={{ position: "absolute", left: LX - 150, top: 880, width: 300, textAlign: "center", fontFamily: MONO, fontSize: 22, color: C.brass, opacity: prog(f, a2, a2 + 10) * (1 - prog(f, a3 + 10, a3 + 20)) }}>
          {Math.min(3, Math.floor(prog(f, a1 + 46, a1 + 90, (x) => x) * 3) + (f >= a1 + 86 ? 1 : 0))} of 3 locked
        </div>
      </AbsoluteFill>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 40, flexDirection: "row", opacity: window01(f, a6, s.frames + 20, 12) }}>
        {[["The treasurer holds", "Rp0"], ["Aldgate holds", "Rp0"]].map(([l, v], i) => (
          <Rise key={l} from={a6 + 4 + i * 10} dy={50}>
            <div style={{ width: 520, padding: "44px 48px", borderRadius: 26, background: "rgba(14,124,102,0.16)", border: `1px solid rgba(25,176,143,0.4)`, fontFamily: SANS }}>
              <div style={{ fontSize: 34, color: C.mist }}>{l}</div>
              <div style={{ fontSize: 150, fontWeight: 900, color: C.jadeHi, letterSpacing: -6, lineHeight: 1.05 }}>{v}</div>
            </div>
          </Rise>
        ))}
      </AbsoluteFill>
      <Captions id="idea" />
      <Voice id="idea" />
    </AbsoluteFill>
  );
};

/* ---------------- honest + next ---------------- */
export const Honest: React.FC = () => {
  const f = useCurrentFrame();
  const a1 = at("honest", "rupiah"), a2 = at("honest", "Everything else"), a3 = at("honest", "Next comes");
  const card = (title: string, color: string, items: string[], from: number, step: number, show = from - 6) => (
    <Rise from={show} dy={40}>
      <div style={{ width: 640, padding: "36px 40px", borderRadius: 24, background: "rgba(246,243,236,0.05)", border: "1px solid rgba(246,243,236,0.12)", fontFamily: SANS }}>
        <Tag color={color}>{title}</Tag>
        <div style={{ marginTop: 22, display: "flex", flexDirection: "column", gap: 16 }}>
          {items.map((it, i) => (
            <div key={it} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 32, color: C.paper, opacity: prog(f, from + i * step, from + i * step + 10), transform: `translateX(${(1 - prog(f, from + i * step, from + i * step + 14)) * -20}px)` }}>
              <span style={{ width: 14, height: 14, borderRadius: 7, background: color, flexShrink: 0 }} />{it}
            </div>
          ))}
        </div>
      </div>
    </Rise>
  );
  return (
    <AbsoluteFill>
      <Bg />
      <Chapter title="What is real, what is next" x={120} />
      <AbsoluteFill style={{ alignItems: "center", paddingTop: 150 }}>
        <div style={{ display: "flex", gap: 40 }}>
          {card("Mocked today", C.brass, ["Rupiah cash in and out", "Phone verification", "Dispute handling"], a1, 16, 6)}
          {card("Real, on Fiber nodes", C.jadeHi, ["Hold invoices for every share", "Fiber nodes in the browser", "Hub signatures, chained record", "Testnet and mainnet builds"], a2 + 4, 8)}
        </div>
        <div style={{ marginTop: 54, display: "flex", alignItems: "center", gap: 22, fontFamily: SANS, opacity: prog(f, a3 - 4, a3 + 8) }}>
          <Tag>Next</Tag>
          {["Pilot with real treasurers", "A stable asset", "Our own liquidity service"].map((t, i) => (
            <div key={t} style={{ padding: "14px 26px", borderRadius: 999, border: `1px solid rgba(217,164,65,0.45)`, color: C.paper, fontSize: 28, opacity: prog(f, a3 + 10 + i * 18, a3 + 22 + i * 18), transform: `scale(${0.9 + 0.1 * prog(f, a3 + 10 + i * 18, a3 + 22 + i * 18)})` }}>{t}</div>
          ))}
        </div>
      </AbsoluteFill>
      <Captions id="honest" />
      <Voice id="honest" />
    </AbsoluteFill>
  );
};

/* ---------------- outro ---------------- */
export const Outro: React.FC = () => {
  const f = useCurrentFrame();
  const s = tl("outro");
  const fadeOut = prog(f, s.frames - 30, s.frames, easeInOut);
  return (
    <AbsoluteFill>
      <Bg />
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: 1 - fadeOut }}>
        <div style={{ marginTop: -80, transform: `scale(${0.9 + 0.1 * prog(f, 0, 40)})` }}><Mark p={0.55 + 0.45 * prog(f, 0, 40, (x) => x)} size={250} /></div>
        <div style={{ fontFamily: SANS, fontWeight: 800, fontSize: 110, letterSpacing: -3, color: C.paper, opacity: prog(f, 8, 24) }}>Aldgate</div>
        <div style={{ fontSize: 50, color: C.paper, marginTop: 4, opacity: prog(f, at("outro", "Save"), at("outro", "Save") + 12) }}>
          <Serif>Save together. </Serif><Serif style={{ color: C.brassHi, opacity: prog(f, at("outro", "Nobody"), at("outro", "Nobody") + 12) }}>Nobody holds the pot.</Serif>
        </div>
        <div style={{ marginTop: 56, display: "flex", gap: 28, fontFamily: MONO, fontSize: 26, color: C.mist }}>
          {["aldgate-five.vercel.app", "aldgate-mainnet.vercel.app", "github.com/angelraph/aldgate"].map((t, i) => (
            <div key={t} style={{ padding: "12px 22px", borderRadius: 12, background: "rgba(246,243,236,0.06)", border: "1px solid rgba(246,243,236,0.12)", opacity: prog(f, 70 + i * 8, 84 + i * 8) }}>{t}</div>
          ))}
        </div>
      </AbsoluteFill>
      <Voice id="outro" />
    </AbsoluteFill>
  );
};
