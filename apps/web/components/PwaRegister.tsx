"use client";

import { useEffect } from "react";
import { registerSw } from "@/lib/push";

/** Registers the service worker once the page is idle, so first paint is not slowed. */
export function PwaRegister() {
  useEffect(() => {
    const go = () => void registerSw();
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(go, { timeout: 5000 });
    else setTimeout(go, 3000);
  }, []);
  return null;
}
