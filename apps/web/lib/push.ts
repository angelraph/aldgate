"use client";

// Web push opt-in. The service worker is registered once per site; the
// subscription is sent to the coordinator for each circle the member is in,
// so alerts for every circle reach this phone.

import { API, api, sessions } from "@/lib/app";

export type PushState = "unsupported" | "denied" | "off" | "waiting" | "on";

export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function registerSw() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return null;
  if (process.env.NODE_ENV !== "production" && !localStorage.getItem("aldgate:sw")) return null;
  return navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => null);
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  return sub && Notification.permission === "granted" ? "on" : "off";
}

const b64 = (s: string) => {
  const pad = "=".repeat((4 - (s.length % 4)) % 4);
  const raw = atob((s + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** Ask permission, subscribe, and tell the coordinator for every saved circle. */
export async function enablePush(): Promise<PushState> {
  if (!pushSupported() || !API) return "unsupported";
  // Chrome may show the question quietly (a bell in the address bar) and never
  // answer if it is ignored. Stop waiting after 25 s so the button is usable again.
  const perm = await Promise.race([
    Notification.requestPermission(),
    new Promise<NotificationPermission>((r) => setTimeout(() => r(Notification.permission), 25_000)),
  ]);
  if (perm !== "granted") return perm === "denied" ? "denied" : "waiting";
  const reg = (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const { publicKey } = await api<{ publicKey: string }>("GET", "/push/key");
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(publicKey) });
  }
  const json = sub.toJSON();
  await Promise.all(sessions().map((s) => api("POST", "/push/subscribe", { subscription: json }, s.token).catch(() => undefined)));
  return "on";
}

/** After joining a new circle, attach the existing subscription to it too. */
export async function syncPush(token: string) {
  if ((await pushState()) !== "on") return;
  const reg = await navigator.serviceWorker.getRegistration("/");
  const sub = await reg?.pushManager.getSubscription();
  if (sub) await api("POST", "/push/subscribe", { subscription: sub.toJSON() }, token).catch(() => undefined);
}
