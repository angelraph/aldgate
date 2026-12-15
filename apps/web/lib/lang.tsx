"use client";

// Bahasa Indonesia first, English on request. Pages render in Bahasa on the
// server, so they stay static and fast; the toggle swaps text in the browser and
// is remembered in localStorage.

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type Lang = "id" | "en";
const LangCtx = createContext<{ lang: Lang; setLang: (l: Lang) => void }>({ lang: "id", setLang: () => {} });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>("id");
  useEffect(() => {
    // LANG_BOOT already picked it before paint (saved choice, else the
    // browser's language); adopt that for strings set through useT.
    const pick: Lang = document.documentElement.lang === "en" ? "en" : "id";
    setLangState(pick);
    document.documentElement.lang = pick;
    tellWorker(pick);
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("aldgate-lang", l);
    document.documentElement.lang = l;
    tellWorker(l);
  };
  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>;
}

/** Phone alerts are shown by the service worker, which cannot read localStorage. */
function tellWorker(l: Lang) {
  if (!("caches" in window)) return;
  caches.open("aldgate-prefs").then((c) => c.put("/__lang", new Response(l))).catch(() => undefined);
}

export const useLang = () => useContext(LangCtx);

/**
 * Inline bilingual text: <L id="Bayar" en="Pay" />
 * Both languages are in the HTML and CSS shows one, chosen by <html lang>,
 * which a tiny script in <head> sets before the first paint. So an English
 * visitor never sees a flash of Bahasa, and pages stay static.
 */
export function L({ id, en }: { id: ReactNode; en: ReactNode }) {
  if (id === en) return <>{id}</>;
  return <><span className="l-id">{id}</span><span className="l-en">{en}</span></>;
}

/** Runs in <head> before paint: saved choice, else the browser's language. */
export const LANG_BOOT = `try{var s=localStorage.getItem("aldgate-lang");var l=s==="en"||s==="id"?s:((navigator.languages||[navigator.language]).some(function(x){return /^(id|ms)\\b/i.test(x)})?"id":"en");document.documentElement.lang=l}catch(e){}`;

/** Same as L for attributes and plain strings. */
export function useT() {
  const { lang } = useLang();
  return (id: string, en: string) => (lang === "en" ? en : id);
}

export function LangToggle({ dark = false }: { dark?: boolean }) {
  const { lang, setLang } = useLang();
  return (
    <div className={`flex rounded-full p-0.5 text-xs font-semibold ${dark ? "bg-white/10" : "bg-ink/5"}`} role="group" aria-label="Language">
      {(["id", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => setLang(l)}
          aria-pressed={lang === l}
          className={`rounded-full px-2.5 py-1 uppercase transition ${
            lang === l ? (dark ? "bg-white text-ink" : "bg-ink text-paper") : dark ? "text-white/70" : "text-muted"
          }`}
        >
          {l}
        </button>
      ))}
    </div>
  );
}
