import { loadFont as loadGeist } from "@remotion/google-fonts/Geist";
import { loadFont as loadSerif } from "@remotion/google-fonts/InstrumentSerif";
import { loadFont as loadMono } from "@remotion/google-fonts/GeistMono";
import { Easing, interpolate } from "remotion";
import timeline from "./timeline.json";

export const SANS = loadGeist("normal", { weights: ["400", "500", "600", "700", "800", "900"], subsets: ["latin"] }).fontFamily;
export const SERIF = loadSerif("italic", { weights: ["400"], subsets: ["latin"] }).fontFamily;
export const SERIF_UP = loadSerif("normal", { weights: ["400"], subsets: ["latin"] }).fontFamily;
export const MONO = loadMono("normal", { weights: ["400", "500"], subsets: ["latin"] }).fontFamily;

export const C = {
  ink: "#0B1410",
  ink2: "#122019",
  jade: "#0E7C66",
  jadeHi: "#19B08F",
  brass: "#D9A441",
  brassHi: "#F2C66B",
  paper: "#F6F3EC",
  mist: "#E6EEE9",
  red: "#D64545",
  dim: "rgba(246,243,236,0.62)",
};

export const FPS = 30;
export const TRANSITION = 15;

export type Word = { t: number; w: string };
export type Cap = { start: number; end: number; words: { t: number; s: string }[] };
export type SceneTL = { id: string; frames: number; lead: number; voiceEnd: number; words: Word[]; caps: Cap[] };
export const TL = timeline as SceneTL[];
export const tl = (id: string) => TL.find((s) => s.id === id)!;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9']/g, "");
/** Frame (scene-local) where a phrase starts being spoken. */
export function at(id: string, phrase: string, nth = 0): number {
  const s = tl(id);
  const want = phrase.split(/\s+/).map(norm).filter(Boolean);
  // a spoken token can hold several words ("In 2025")
  const toks = s.words.flatMap((w) => w.w.split(/\s+/).map((x) => ({ t: w.t, w: norm(x) })));
  let hits = 0;
  for (let i = 0; i < toks.length; i++) {
    let ok = true;
    for (let j = 0; j < want.length; j++) if ((toks[i + j]?.w ?? "") !== want[j]) { ok = false; break; }
    if (ok && hits++ === nth) return s.lead + Math.round(toks[i].t * FPS);
  }
  throw new Error(`phrase not found in ${id}: ${phrase}`);
}

export const ease = Easing.bezier(0.22, 1, 0.36, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
/** 0..1 progress between two frames with an ease-out curve. */
export const prog = (f: number, a: number, b: number, e = ease) => interpolate(f, [a, b], [0, 1], { ...clamp, easing: e });
/** fade in over [a, a+d], fade out over [b-d, b] */
export const window01 = (f: number, a: number, b: number, d = 12) =>
  Math.min(prog(f, a, a + d), 1 - prog(f, b - d, b, Easing.in(Easing.quad)));
