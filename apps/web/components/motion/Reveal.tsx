"use client";

// Scroll reveals. Reveal fades children up when they enter the viewport.
// WordReveal is the Linear move: a paragraph that lights up word by word as
// you scroll through it. Spot gives a card the pointer-following glow border.

import { useEffect, useRef, useState, type ReactNode, type ElementType } from "react";
import { useT } from "@/lib/lang";

export function Reveal({ children, delay = 0, className = "", as: Tag = "div" }: { children: ReactNode; delay?: number; className?: string; as?: ElementType }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // The observer's first report says where the element starts, without
    // forcing a layout per element. Already on screen: leave it visible, no
    // animation, no flash. Below the fold: arm it and fade it up later.
    let first = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          if (!first) el.dataset.in = "1";
          io.disconnect();
        } else if (first) el.dataset.armed = "1";
        first = false;
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <Tag ref={ref} data-reveal="" className={className} style={{ ["--d" as string]: `${delay}ms` }}>
      {children}
    </Tag>
  );
}

export function WordReveal({ id, en, className = "" }: { id: string; en: string; className?: string }) {
  const text = useT()(id, en);
  const ref = useRef<HTMLParagraphElement>(null);
  const [p, setP] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        const vh = window.innerHeight;
        setP(Math.max(0, Math.min(1, (vh * 0.85 - r.top) / (r.height + vh * 0.35))));
      });
    };
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => {
      window.removeEventListener("scroll", on);
      cancelAnimationFrame(raf);
    };
  }, []);
  const words = text.split(" ");
  return (
    <p ref={ref} className={className}>
      {words.map((w, i) => (
        <span key={i} style={{ opacity: i / words.length < p ? 1 : 0.48, transition: "opacity .25s" }}>
          {w}{" "}
        </span>
      ))}
    </p>
  );
}

export function Spot({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className={`spot ${className}`}
      onPointerMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${e.clientX - r.left}px`);
        el.style.setProperty("--my", `${e.clientY - r.top}px`);
      }}
    >
      {children}
    </div>
  );
}
