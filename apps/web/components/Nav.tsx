"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { L, LangToggle } from "@/lib/lang";
import { Wordmark } from "./Logo";
import { MAINNET, OTHER_SITE } from "@/lib/chain";

/** Testnet | Mainnet. Each network is its own copy of the site. */
export function NetSwitch() {
  const on = "rounded-full px-2.5 py-1 font-semibold";
  return (
    <div className="flex items-center rounded-full border border-white/15 p-0.5 text-xs" aria-label="Network">
      {MAINNET
        ? <><a href={OTHER_SITE} className={`${on} text-white/60 hover:text-white`}>Testnet</a><span className={`${on} bg-brass text-forest`}>Mainnet</span></>
        : <><span className={`${on} bg-white/15 text-white`}>Testnet</span><a href={OTHER_SITE} className={`${on} text-white/60 hover:text-white`}>Mainnet</a></>}
    </div>
  );
}

export const NAV = [
  { href: "/cara-kerja", id: "Cara kerja", en: "How it works" },
  { href: "/bukti", id: "Bukti", en: "Proof" },
  { href: "/keamanan", id: "Keamanan", en: "Security" },
  { href: "/bandingkan", id: "Bandingkan", en: "Compare" },
  { href: "/harga", id: "Harga", en: "Pricing" },
  { href: "/faq", id: "FAQ", en: "FAQ" },
];

export function Nav() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 8);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  useEffect(() => setOpen(false), [path]);

  return (
    <>
      <div className="border-b border-white/5 bg-[#020a06]">
        <div className="wrap flex items-center justify-center gap-4 py-1.5 sm:justify-between">
          <Link href="/bukti" className="text-center text-[13px] text-white/70 sm:truncate sm:text-left transition hover:text-white">
            <span className="mr-2 inline-block h-1.5 w-1.5 animate-pulse-dot rounded-full bg-jade-bright align-middle" />
            {MAINNET
              ? <L id="CKB mainnet: CKB sungguhan, hanya di dompetmu sendiri. Lihat arisan mainnet yang sudah lunas" en="CKB mainnet: real CKB, kept only in your own wallet. See a mainnet circle settled with real CKB" />
              : <L id="Berjalan di CKB testnet lewat Fiber Network. Lihat buktinya, termasuk arisan di mainnet" en="Running on CKB testnet over Fiber Network. See the proof, mainnet run included" />}
            <span aria-hidden> →</span>
          </Link>
          <div className="hidden shrink-0 sm:block"><NetSwitch /></div>
        </div>
      </div>
      <header
        className={`sticky top-0 z-50 transition-all duration-300 ${
          scrolled ? "border-b border-white/10 bg-forest/80 backdrop-blur-xl" : "border-b border-transparent bg-forest"
        }`}
      >
        <nav className="wrap flex h-16 items-center justify-between gap-4">
          <Link href="/" aria-label="Aldgate home">
            <Wordmark light />
          </Link>
          <div className="hidden items-center gap-1 lg:flex">
            {NAV.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition ${
                  path === n.href ? "bg-white/10 text-white" : "text-white/60 hover:text-white"
                }`}
              >
                <L id={n.id} en={n.en} />
              </Link>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <div className="hidden sm:block">
              <LangToggle dark />
            </div>
            <Link
              href="/saya"
              className={`hidden whitespace-nowrap rounded-full px-3 py-1.5 text-sm transition md:inline-block ${path === "/saya" ? "bg-white/10 text-white" : "text-white/60 hover:text-white"}`}
            >
              <L id="Arisanku" en="My circles" />
            </Link>
            <Link href="/coba" className="btn hidden h-10 whitespace-nowrap bg-jade-glow px-4 text-sm text-forest hover:bg-white sm:inline-flex">
              <L id="Coba 2 menit" en="Try it in 2 min" />
            </Link>
            <button
              className="grid h-10 w-10 place-items-center rounded-full border border-white/15 lg:hidden"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              aria-label="Menu"
            >
              <span className="relative block h-3 w-4">
                <span className={`absolute left-0 h-0.5 w-4 bg-white transition ${open ? "top-1.5 rotate-45" : "top-0"}`} />
                <span className={`absolute left-0 top-1.5 h-0.5 w-4 bg-white transition ${open ? "opacity-0" : ""}`} />
                <span className={`absolute left-0 h-0.5 w-4 bg-white transition ${open ? "top-1.5 -rotate-45" : "top-3"}`} />
              </span>
            </button>
          </div>
        </nav>
        {open && (
          <div className="wrap animate-rise pb-6 lg:hidden">
            <div className="grid gap-1 border-t border-white/10 pt-4 text-white">
              {[...NAV, { href: "/saya", id: "Arisanku", en: "My circles" }, { href: "/tentang", id: "Tentang", en: "About" },{ href: "/kabar", id: "Kabar", en: "Changelog" }].map((n) => (
                <Link key={n.href} href={n.href} className="rounded-xl px-3 py-3 text-lg font-semibold hover:bg-white/5">
                  <L id={n.id} en={n.en} />
                </Link>
              ))}
              <div className="mt-3 flex items-center justify-between gap-2 px-3">
                <LangToggle dark />
                <NetSwitch />
                <Link href="/coba" className="btn h-11 bg-jade-glow text-sm text-forest">
                  <L id="Coba 2 menit" en="Try it in 2 min" />
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>
    </>
  );
}
