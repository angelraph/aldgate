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
    const saved = localStorage.getItem("aldgate-lang");
    if (saved === "en" || saved === "id") setLangState(saved);
  }, []);
  const setLang = (l: Lang) => {
    setLangState(l);
    localStorage.setItem("aldgate-lang", l);
    document.documentElement.lang = l;
  };
  return <LangCtx.Provider value={{ lang, setLang }}>{children}</LangCtx.Provider>;
}

export const useLang = () => useContext(LangCtx);

/** Inline bilingual text: <L id="Bayar" en="Pay" /> */
export function L({ id, en }: { id: ReactNode; en: ReactNode }) {
  const { lang } = useLang();
  return <>{lang === "en" ? en : id}</>;
}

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
