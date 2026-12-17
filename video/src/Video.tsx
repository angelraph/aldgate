import React from "react";
import { AbsoluteFill, Audio, interpolate, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { TransitionSeries, linearTiming, springTiming } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { BrowserScene, Shot } from "./Browser";
import { Honest, Idea, Intro, Outro, Problem } from "./Kinetic";
import { C, TL, TRANSITION, clamp } from "./theme";
import { Sfx } from "./common";

type Def = { id: string; el: React.ReactNode; into?: "fade" | "slide" | "wipe" | "up" };
const B = (id: string, chapter: string, n: string, shots: Shot[], enter = false) => <BrowserScene id={id} chapter={chapter} n={n} shots={shots} enter={enter} />;

const SCENES: Def[] = [
  { id: "intro", el: <Intro /> },
  { id: "problem", el: <Problem />, into: "fade" },
  { id: "idea", el: <Idea />, into: "wipe" },
  { id: "landing", into: "up", el: B("landing", "Landing page", "01", [
    { img: "landing_top" },
    { img: "landing_full", at: "shows live", scroll: [0, 0.32] },
    { img: "landing_full", at: "Everything is in", scroll: [0.32, 0.55], tr: "fade" },
  ], true) },
  { id: "pages", into: "fade", el: B("pages", "How it works, compare, pricing, security", "02", [
    { img: "how_full", scroll: [0.05, 0.4] },
    { img: "compare_full", at: "Compare puts", scroll: [0, 0.35], tr: "slide" },
    { img: "pricing_full", at: "Pricing is", scroll: [0, 0.3], tr: "slide" },
    { img: "security_full", at: "And the security", scroll: [0.05, 0.35], tr: "slide" },
  ]) },
  { id: "wallet", into: "slide", el: B("wallet", "A Fiber node in your browser", "03", [
    { img: "wallet_closed" },
    { img: "wallet_password", at: "Ani unlocks" },
    { img: "wallet_running", at: "On testnet" },
    { img: "wallet_topup", at: "one tap" },
    { img: "wallet_step1", at: "Aldgate sends" },
    { img: "wallet_step2", at: "the hub opens" },
    { img: "wallet_funded", at: "and sends two", tr: "up" },
  ]) },
  { id: "create", into: "slide", el: B("create", "Create a circle", "04", [
    { img: "create_empty" },
    { img: "create_filled", at: "She names" },
    { img: "create_plan", at: "Aldgate shows", tr: "up" },
    { img: "create_submit", at: "and writes" },
  ]) },
  { id: "join", into: "slide", el: B("join", "Members join with a code", "05", [
    { img: "join_empty" },
    { img: "join_filled", at: "type their name" },
    { img: "join_done", at: "the key", tr: "slide" },
  ]) },
  { id: "open", into: "slide", el: B("open", "Draw the order and open round one", "06", [
    { img: "treasurer_ready" },
    { img: "treasurer_drawn", at: "The order is" },
    { img: "treasurer_open", at: "Then she opens", tr: "up" },
  ]) },
  { id: "pay", into: "slide", el: B("pay", "Pay your share", "07", [
    { img: "round_recipient_waiting" },
    { img: "round_pay", at: "A payer taps", tr: "slide" },
    { img: "round_one_locked", at: "and the share is locked" },
    { img: "round_all_locked", at: "Nobody else", tr: "slide" },
  ]) },
  { id: "settle", into: "fade", el: B("settle", "Settle together", "08", [
    { img: "round_all_locked" },
    { img: "round_record", at: "and the recipient's", tr: "up" },
    { img: "round_settled", at: "Each step", tr: "slide" },
  ]) },
  { id: "tryroom", into: "slide", el: B("tryroom", "The judge room: try it in two minutes", "09", [
    { img: "try_top" },
    { img: "try_start", at: "In the first room" },
    { img: "try_pay", at: "you pay" },
    { img: "try_settled", at: "and the round settles", tr: "up" },
    { img: "try_vanish_start", at: "In the second room", tr: "slide" },
    { img: "try_vanish_waiting", at: "Nobody chases" },
    { img: "try_refunded", at: "every locked share", tr: "up" },
  ]) },
  { id: "verify", into: "slide", el: B("verify", "Verify the record yourself", "10", [
    { img: "verify_top" },
    { img: "verify_cheat", at: "Press" },
    { img: "verify_broken_row", at: "and the chain breaks", tr: "up" },
  ]) },
  { id: "proof", into: "slide", el: B("proof", "Proof of every run", "11", [
    { img: "proof_top" },
    { img: "proof_full", at: "lists every", scroll: [0.08, 0.3] },
    { img: "proof_browser", at: "On December", tr: "slide" },
  ]) },
  { id: "mainnet", into: "slide", el: B("mainnet", "Mainnet, with real CKB", "12", [
    { img: "mainnet_top" },
    { img: "mainnet_circle", at: "we ran", tr: "up" },
    { img: "mainnet_rounds", at: "every share", tr: "slide" },
    { img: "mainnet_wallet", at: "Members keep", tr: "slide" },
  ]) },
  { id: "honest", into: "wipe", el: <Honest /> },
  { id: "outro", into: "fade", el: <Outro /> },
];

const presentation = (k: Def["into"]) => {
  if (k === "slide") return slide({ direction: "from-right" });
  if (k === "wipe") return wipe({ direction: "from-left" });
  if (k === "up") return slide({ direction: "from-bottom" });
  return fade();
};

export const total = TL.reduce((a, s) => a + s.frames, 0) - TRANSITION * (TL.length - 1);

const Progress: React.FC = () => {
  const f = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return <div style={{ position: "absolute", left: 0, bottom: 0, height: 4, width: `${(f / durationInFrames) * 100}%`, background: `linear-gradient(90deg, ${C.jade}, ${C.brass})`, opacity: 0.85 }} />;
};

export const Video: React.FC = () => {
  const { durationInFrames } = useVideoConfig();
  let t = 0;
  const whooshes: number[] = [];
  SCENES.forEach((d, i) => {
    const fr = TL.find((s) => s.id === d.id)!.frames;
    if (i > 0 && (d.into === "slide" || d.into === "wipe" || d.into === "up")) whooshes.push(t - TRANSITION - 4);
    t += fr - TRANSITION;
  });
  return (
    <AbsoluteFill style={{ background: C.ink }}>
      <TransitionSeries>
        {SCENES.flatMap((d, i) => {
          const fr = TL.find((s) => s.id === d.id)!.frames;
          const seq = <TransitionSeries.Sequence key={d.id} durationInFrames={fr}>{d.el}</TransitionSeries.Sequence>;
          if (i === 0) return [seq];
          return [
            <TransitionSeries.Transition key={d.id + "-t"} presentation={presentation(d.into)} timing={d.into === "fade" ? linearTiming({ durationInFrames: TRANSITION }) : springTiming({ durationInFrames: TRANSITION, config: { damping: 200 } })} />,
            seq,
          ];
        })}
      </TransitionSeries>
      {whooshes.map((w, i) => <Sfx key={i} at={w} src="whoosh.wav" volume={0.18} />)}
      <Audio src={staticFile("pad.wav")} volume={(f) => interpolate(f, [0, 60, durationInFrames - 120, durationInFrames], [0, 0.11, 0.11, 0], clamp)} />
      <Progress />
    </AbsoluteFill>
  );
};
