// Language for the whole site. Both languages are in the HTML and CSS shows
// one, chosen by <html lang>, which LANG_BOOT sets in <head> before the first
// paint. So an English visitor never sees a flash of Bahasa, and pages stay
// static.
//
// No "use client" here on purpose: L is plain markup, so on a server page it
// renders to HTML and costs nothing in the browser. The interactive parts live
// in langClient.tsx and are re-exported below.

import type { ReactNode } from "react";

export { LangProvider, LangToggle, useLang, useT, type Lang } from "./langClient";

/** Inline bilingual text: <L id="Bayar" en="Pay" /> */
export function L({ id, en }: { id: ReactNode; en: ReactNode }) {
  if (id === en) return <>{id}</>;
  return <><span className="l-id">{id}</span><span className="l-en">{en}</span></>;
}

/** Runs in <head> before paint: saved choice, else the browser's language. */
export const LANG_BOOT = `try{var s=localStorage.getItem("aldgate-lang");var l=s==="en"||s==="id"?s:((navigator.languages||[navigator.language]).some(function(x){return /^(id|ms)\\b/i.test(x)})?"id":"en");document.documentElement.lang=l}catch(e){}`;