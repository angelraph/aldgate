"use client";

// Flowing ribbons behind the hero, our take on Stripe's wave canvas, in the
// logo's jade and brass. Plain canvas 2D, no library. It pauses when it scrolls
// out of view or the tab is hidden, and draws one still frame for people who
// ask for reduced motion.

import { useEffect, useRef } from "react";

const STRANDS = [
  { hue: [3, 186, 137], amp: 0.16, freq: 1.4, speed: 0.22, y: 0.62, width: 0.34, phase: 0 },
  { hue: [14, 124, 102], amp: 0.2, freq: 1.1, speed: 0.17, y: 0.7, width: 0.42, phase: 1.7 },
  { hue: [217, 164, 65], amp: 0.12, freq: 1.8, speed: 0.28, y: 0.58, width: 0.16, phase: 3.1 },
  { hue: [79, 224, 181], amp: 0.1, freq: 2.2, speed: 0.33, y: 0.66, width: 0.1, phase: 4.4 },
];

export function Ribbons({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, visible = true, t0 = performance.now();

    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = c.clientWidth; h = c.clientHeight;
      c.width = w * dpr; c.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const frame = (now: number) => {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (const s of STRANDS) {
        const lines = 26;
        for (let i = 0; i < lines; i++) {
          const k = i / lines;
          ctx.beginPath();
          for (let x = -20; x <= w + 20; x += 14) {
            const u = x / w;
            const y =
              h * s.y +
              Math.sin(u * Math.PI * s.freq + t * s.speed * 3 + s.phase + k * 0.9) * h * s.amp +
              Math.sin(u * Math.PI * 3.2 - t * s.speed * 2 + k * 2) * h * 0.03 +
              (k - 0.5) * h * s.width * (0.6 + 0.4 * Math.sin(u * 3 + t * 0.4));
            if (x === -20) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          }
          const a = 0.05 + 0.13 * Math.sin(k * Math.PI);
          ctx.strokeStyle = `rgba(${s.hue[0]},${s.hue[1]},${s.hue[2]},${a})`;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = "source-over";
      if (!reduce && visible) raf = requestAnimationFrame(frame);
    };

    size();
    const ro = new ResizeObserver(size);
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => {
      visible = !!e?.isIntersecting;
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(frame);
    });
    io.observe(c);
    const vis = () => {
      visible = document.visibilityState === "visible";
      cancelAnimationFrame(raf);
      if (visible) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", vis);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return <canvas ref={ref} className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} aria-hidden />;
}
