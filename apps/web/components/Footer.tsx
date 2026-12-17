import Link from "next/link";
import { L } from "@/lib/lang";
import { Wordmark } from "./Logo";
import { MAINNET } from "@/lib/chain";

const COLS = [
  {
    id: "Produk", en: "Product",
    links: [
      ["/cara-kerja", "Cara kerja", "How it works"],
      ["/coba", "Coba sekarang", "Try it now"],
      ["/buat", "Buat arisan", "Start a circle"],
      ["/saya", "Arisanku", "My circles"],
      ["/dompet", "Dompet Fiber", "Fiber wallet"],
      ["/harga", "Harga", "Pricing"],
      ["/bandingkan", "Bandingkan", "Compare"],
    ],
  },
  {
    id: "Kepercayaan", en: "Trust",
    links: [
      ["/bukti", "Bukti testnet dan mainnet", "Testnet and mainnet proof"],
      ["/keamanan", "Keamanan", "Security"],
      ["/verifikasi", "Verifikasi undian", "Verify a draw"],
      ["/privasi", "Privasi", "Privacy"],
      ["/syarat", "Syarat", "Terms"],
    ],
  },
  {
    id: "Aldgate", en: "Aldgate",
    links: [
      ["/tentang", "Tentang", "About"],
      ["/kabar", "Kabar terbaru", "Changelog"],
      ["/developer", "Developer", "Developers"],
      ["/faq", "FAQ", "FAQ"],
      ["/survei", "Ikut survei", "Take the survey"],
    ],
  },
] as const;

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-forest text-white">
      <div className="hairline-glow" />
      <div className="pat-kawung pointer-events-none absolute inset-0 opacity-40 fade-mask-b" />
      <div className="wrap relative grid gap-12 py-16 md:grid-cols-[1.4fr_repeat(3,1fr)]">
        <div>
          <Wordmark light />
          <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted-dark">
            <L
              id="Arisan tanpa pegang uang. Setiap setoran terkunci untuk penerima giliran, dan lunas bersama atau kembali bersama."
              en="Save together, nobody holds the pot. Every share is locked for the person whose turn it is, and settles together or refunds together."
            />
          </p>
          <a href="https://github.com/angelraph/aldgate" className="mt-6 inline-block text-sm text-white/70 underline-offset-4 hover:text-white hover:underline">
            GitHub ↗
          </a>
        </div>
        {COLS.map((c) => (
          <div key={c.en}>
            <p className="eyebrow text-muted-dark"><L id={c.id} en={c.en} /></p>
            <ul className="mt-4 space-y-2.5">
              {c.links.map(([href, id, en]) => (
                <li key={href}>
                  <Link href={href} className="text-sm text-white/75 transition hover:text-white">
                    <L id={id} en={en} />
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="wrap relative flex flex-col gap-2 border-t border-white/10 py-6 text-xs text-muted-dark sm:flex-row sm:justify-between">
        <span>
          {MAINNET ? (
            <L
              id="Prototipe hackathon di CKB mainnet. Pakai jumlah kecil; uangmu hanya ada di dompetmu sendiri dan bisa ditarik kapan saja."
              en="Hackathon prototype on CKB mainnet. Use small amounts; your money only sits in your own wallet and can be withdrawn any time."
            />
          ) : (
            <L
              id="Prototipe hackathon di CKB testnet. Belum ada uang sungguhan. Versi mainnet ada di aldgate-mainnet.vercel.app."
              en="Hackathon prototype on CKB testnet. No real money here. The mainnet version is at aldgate-mainnet.vercel.app."
            />
          )}
        </span>
        <span>Fiber Network · Nervos CKB · 2026</span>
      </div>
    </footer>
  );
}
