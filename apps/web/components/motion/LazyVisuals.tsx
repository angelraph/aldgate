"use client";

// The dot map and the gate burst are pure decoration and draw a lot of SVG.
// They load only when their spot comes near the screen. Until then a box of the
// same shape holds their place, so nothing jumps when they appear.

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const DotMap = dynamic(() => import("./Visuals").then((m) => m.DotMap), { ssr: false });
const GateBurst = dynamic(() => import("./Visuals").then((m) => m.GateBurst), { ssr: false });

function useNear<T extends Element>() {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e?.isIntersecting) {
          setNear(true);
          io.disconnect();
        }
      },
      { rootMargin: "400px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return [ref, near] as const;
}

export function LazyDotMap({ className = "" }: { className?: string }) {
  const [ref, near] = useNear<HTMLDivElement>();
  return (
    <div ref={ref} className={className} style={{ aspectRatio: "990 / 360" }}>
      {near && <DotMap className="h-full w-full" />}
    </div>
  );
}

export function LazyGateBurst({ className = "" }: { className?: string }) {
  const [ref, near] = useNear<HTMLDivElement>();
  return (
    <div ref={ref} className={className} style={{ aspectRatio: "600 / 320" }} aria-hidden>
      {near && <GateBurst className="h-full w-full" />}
    </div>
  );
}
