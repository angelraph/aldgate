import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Bg, Captions, Chapter, Sfx, Voice } from "./common";
import { C, MONO, SANS, at, clamp, easeInOut, prog, tl } from "./theme";
import metaPages from "../public/shots/meta.json";
import metaFlow from "../public/shots/meta-flow.json";

type Meta = { url: string; full: boolean; h: number; scrollY: number; click: { x: number; y: number; w: number; h: number } | null };
const META = { ...(metaPages as Record<string, Meta>), ...(metaFlow as Record<string, Meta>) };

export type Shot = {
  img: string;
  /** phrase in the narration where this shot appears */
  at?: string;
  /** for full-page shots: scroll range as fractions of the scrollable height */
  scroll?: [number, number];
  tr?: "fade" | "slide" | "up";
  /** Ken Burns amount */
  zoom?: number;
};

// Window geometry: content is 1440x810, exactly the capture viewport (screens are 2x).
const W = 1440, H = 810, BAR = 44;
const LEFT = (1920 - W) / 2, TOP = 82;
const T = 14; // shot transition frames

const Cursor: React.FC<{ x: number; y: number; press: number }> = ({ x, y, press }) => (
  <svg width={40} height={40} viewBox="0 0 24 24" style={{ position: "absolute", left: x - 6, top: y - 3, transform: `scale(${1 - press * 0.16})`, transformOrigin: "6px 3px", filter: "drop-shadow(0 4px 8px rgba(0,0,0,0.45))" }}>
    <path d="M5 2 L5 20 L9.6 15.6 L12.6 22 L15.6 20.6 L12.7 14.4 L19 14.4 Z" fill="#fff" stroke="#0B1410" strokeWidth={1.4} strokeLinejoin="round" />
  </svg>
);

export const BrowserScene: React.FC<{ id: string; shots: Shot[]; chapter: string; n?: string; enter?: boolean }> = ({ id, shots, chapter, n, enter }) => {
  const f = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = tl(id);

  // When does each shot start? Anchored shots start just before their phrase; the rest fill evenly.
  const anchors: (number | null)[] = shots.map((sh, i) => (i === 0 ? 0 : sh.at ? Math.max(0, at(id, sh.at) - 8) : null));
  const starts = anchors.slice() as number[];
  for (let i = 1; i < shots.length; i++) {
    if (anchors[i] != null) continue;
    let j = i; while (j < shots.length && anchors[j] == null) j++;
    const a = starts[i - 1], b = j < shots.length ? (anchors[j] as number) : s.frames - 20;
    for (let k = i; k < j; k++) starts[k] = Math.round(a + ((b - a) * (k - i + 1)) / (j - i + 1));
    i = j - 1;
  }
  const ends = starts.map((v, i) => (i + 1 < starts.length ? starts[i + 1] : s.frames + 30));

  // window entrance
  const ep = enter ? spring({ frame: f, fps, config: { damping: 20, stiffness: 90, mass: 1.1 } }) : 1;
  const current = starts.reduce((acc, st, i) => (f >= st + T / 2 ? i : acc), 0);
  const url = META[shots[current].img]?.url ?? "";

  // cursor path through the scene's clicks
  let prev = { x: 980, y: 620 };
  const cursors = shots.map((sh, i) => {
    const m = META[sh.img];
    if (!m?.click) return null;
    const dur = ends[i] - starts[i];
    const press = Math.max(14, Math.min(Math.round(dur * 0.62), dur - 10));
    const c = { from: prev, to: { x: m.click.x, y: m.click.y }, box: m.click, press, arriveA: Math.max(2, press - 30), arriveB: press - 5 };
    prev = c.to;
    return c;
  });

  return (
    <AbsoluteFill>
      <Bg />
      <Chapter n={n} title={chapter} />
      <div style={{
        position: "absolute", left: LEFT, top: TOP, width: W, height: H + BAR, borderRadius: 16, overflow: "hidden",
        background: "#1a2420", boxShadow: "0 40px 90px rgba(0,0,0,0.55), 0 0 0 1px rgba(246,243,236,0.10)",
        transform: `perspective(1800px) translateY(${(1 - ep) * 90}px) rotateX(${(1 - ep) * 14}deg) scale(${0.94 + 0.06 * ep})`, opacity: interpolate(ep, [0, 0.4], [0, 1], clamp),
      }}>
        {/* title bar */}
        <div style={{ height: BAR, display: "flex", alignItems: "center", padding: "0 18px", gap: 9, background: "linear-gradient(#202c27,#1a2420)", borderBottom: "1px solid rgba(246,243,236,0.07)" }}>
          {["#E5675E", "#E9B44C", "#5FBF6A"].map((c) => <div key={c} style={{ width: 13, height: 13, borderRadius: 7, background: c, opacity: 0.85 }} />)}
          <div style={{ marginLeft: 22, flex: 1, maxWidth: 760, height: 28, borderRadius: 8, background: "rgba(0,0,0,0.28)", display: "flex", alignItems: "center", gap: 10, padding: "0 14px", fontFamily: SANS, fontSize: 16, color: "rgba(246,243,236,0.78)" }}>
            <svg width={12} height={14} viewBox="0 0 12 14"><rect x={1} y={6} width={10} height={7} rx={1.5} fill="rgba(246,243,236,0.6)" /><path d="M3.5 6V4.2a2.5 2.5 0 0 1 5 0V6" stroke="rgba(246,243,236,0.6)" strokeWidth={1.4} fill="none" /></svg>
            <span>{url}</span>
          </div>
        </div>
        {/* page */}
        <div style={{ position: "relative", width: W, height: H, overflow: "hidden", background: C.paper }}>
          {shots.map((sh, i) => {
            const st = starts[i], en = ends[i];
            if (f < st - 1 || f > en + T + 1) return null;
            const m = META[sh.img];
            if (!m) return null;
            const local = f - st, dur = en - st;
            const pin = i === 0 ? 1 : prog(f, st, st + T, easeInOut);
            const pout = i + 1 < shots.length ? prog(f, en, en + T, easeInOut) : 0;
            const tr = sh.tr ?? "fade";
            let style: React.CSSProperties = {};
            if (tr === "fade") style = { opacity: pin };
            if (tr === "up") style = { opacity: pin, transform: `translateY(${(1 - pin) * 40}px)` };
            if (tr === "slide") style = { transform: `translateX(${(1 - pin) * W}px)`, boxShadow: pin < 1 ? "-30px 0 60px rgba(0,0,0,0.35)" : undefined };
            const nextTr = shots[i + 1]?.tr ?? "fade";
            if (nextTr === "slide" && pout > 0) style = { ...style, transform: `translateX(${-pout * W * 0.3}px)`, filter: `brightness(${1 - pout * 0.3})` };
            const imgH = m.full ? m.h : H;
            let inner: React.CSSProperties;
            const cur = cursors[i];
            if (m.full) {
              const [a, b] = sh.scroll ?? [0, 0.35];
              const y = interpolate(local, [0, dur + T], [a, b], { ...clamp, easing: easeInOut }) * (imgH - H);
              inner = { transform: `translateY(${-y}px)` };
            } else {
              const z = sh.zoom ?? (cur ? 0.07 : 0.03);
              const zp = cur ? prog(local, 0, cur.press + 10, easeInOut) : prog(local, 0, dur + T, (x) => x);
              const ox = cur ? cur.to.x : W / 2, oy = cur ? cur.to.y : H / 2;
              inner = { transform: `scale(${1 + z * zp})`, transformOrigin: `${ox}px ${oy}px` };
            }
            let cursorEl = null;
            if (cur) {
              const mv = prog(local, cur.arriveA, cur.arriveB, easeInOut);
              const x = cur.from.x + (cur.to.x - cur.from.x) * mv, y = cur.from.y + (cur.to.y - cur.from.y) * mv;
              const press = Math.max(0, 1 - Math.abs(local - cur.press) / 4);
              const ring = prog(local, cur.press, cur.press + 18);
              const hl = interpolate(local, [cur.arriveB - 6, cur.arriveB + 2, cur.press + 14, cur.press + 26], [0, 1, 1, 0], clamp);
              const curOpacity = interpolate(local, [0, 6], [0, 1], clamp) * (1 - pout);
              cursorEl = (
                <>
                  <div style={{ position: "absolute", left: cur.box.x - cur.box.w / 2 - 6, top: cur.box.y - cur.box.h / 2 - 6, width: cur.box.w + 12, height: cur.box.h + 12, borderRadius: 14, border: `3px solid ${C.brass}`, boxShadow: `0 0 0 6px rgba(217,164,65,0.22)`, opacity: hl }} />
                  {local >= cur.press && <div style={{ position: "absolute", left: cur.to.x - 40 * ring, top: cur.to.y - 40 * ring, width: 80 * ring, height: 80 * ring, borderRadius: "50%", border: `3px solid ${C.jadeHi}`, opacity: 1 - ring }} />}
                  <div style={{ opacity: curOpacity }}><Cursor x={x} y={y} press={press} /></div>
                </>
              );
            }
            return (
              <div key={i} style={{ position: "absolute", inset: 0, overflow: "hidden", zIndex: i, ...style }}>
                <div style={{ position: "absolute", left: 0, top: 0, width: W, height: imgH, ...inner }}>
                  <Img src={staticFile(`shots/${sh.img}.png`)} style={{ width: W, height: imgH, display: "block" }} />
                  {cursorEl}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Captions id={id} />
      <Voice id={id} />
      {cursors.map((c, i) => (c ? <Sfx key={i} at={starts[i] + c.press} src="click.wav" volume={0.45} /> : null))}
    </AbsoluteFill>
  );
};

export const MonoLine: React.FC<{ children: React.ReactNode }> = ({ children }) => <span style={{ fontFamily: MONO }}>{children}</span>;
