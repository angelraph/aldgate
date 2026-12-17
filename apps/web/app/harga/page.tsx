import type { Metadata } from "next";
import Link from "next/link";
import { L } from "@/lib/lang";
import { H2, NextPage, PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Harga", description: "Rp1.000 per anggota per putaran. Pengembalian gratis. Tanpa biaya tersembunyi." };

const PLANS = [
  {
    id: "Arisan", en: "Circle", price: "Rp1.000", unitId: "per anggota per putaran", unitEn: "per member per round",
    points: [
      ["Semua fitur arisan", "Every circle feature"],
      ["Kocok yang bisa diperiksa", "Checkable draw"],
      ["Pengembalian gratis kalau putaran batal", "Free refunds when a round is cancelled"],
      ["Rapor arisan untuk setiap anggota", "Arisan record for every member"],
    ],
    cta: ["/buat", "Buat arisan", "Start a circle"], featured: true,
  },
  {
    id: "Arisan lelang", en: "Bidding circle", price: "1%", unitId: "dari potongan pemenang lelang", unitEn: "of the winning bid's discount",
    points: [
      ["Tawaran terkunci, yang kalah kembali seketika", "Bids locked, losers refunded instantly"],
      ["Potongan dibagi ke anggota lain", "Discount shared with the other members"],
      ["Tidak ada biaya untuk tawaran yang kalah", "No fee on losing bids"],
    ],
    cta: ["/cara-kerja", "Cara kerja", "How it works"],
  },
  {
    id: "Komunitas dan koperasi", en: "Communities and co-ops", price: "Rp0", unitId: "untuk 3 bulan pertama", unitEn: "for the first 3 months",
    points: [
      ["Banyak arisan dalam satu dasbor", "Many circles in one dashboard"],
      ["Ekspor catatan untuk pembukuan", "Record export for bookkeeping"],
      ["Bantuan langsung saat mulai", "Hands-on help to get started"],
    ],
    cta: ["/tentang", "Hubungi kami", "Contact us"],
  },
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Harga" eyebrowEn="Pricing"
        titleId={<>Seribu rupiah. <span className="text-muted">Itu saja.</span></>}
        titleEn={<>One thousand rupiah. <span className="text-muted">That's it.</span></>}
        leadId="Biaya dibayar sebagai pembayaran Fiber tersendiri, terlihat di catatan arisan seperti setoran lainnya. Tidak ada potongan diam-diam dari pot."
        leadEn="The fee is paid as its own Fiber payment, visible in the circle's record like any other share. Nothing is skimmed from the pot."
      />
      <Section tone="white">
        <h2 className="sr-only"><L id="Pilihan biaya" en="Plans" /></h2>
        <div className="grid gap-4 lg:grid-cols-3">
          {PLANS.map((p) => (
            <div key={p.en} className={`flex flex-col rounded-3xl p-8 ${p.featured ? "bg-gradient-to-br from-[#0a2219] to-[#04140c] text-white shadow-[0_40px_80px_-40px_rgba(3,186,137,.6)] ring-1 ring-jade-glow/30" : "border border-line bg-paper"}`}>
              <h3 className="text-lg font-bold"><L id={p.id} en={p.en} /></h3>
              <p className="mt-6 font-mono text-5xl font-bold tracking-tight">{p.price}</p>
              <p className={`mt-2 text-sm ${p.featured ? "text-white/60" : "text-muted"}`}><L id={p.unitId} en={p.unitEn} /></p>
              <ul className="mt-8 flex-1 space-y-3">
                {p.points.map(([a, b]) => (
                  <li key={a} className="flex gap-3 text-sm">
                    <span className={p.featured ? "text-brass" : "text-jade"}>✓</span>
                    <span className={p.featured ? "text-white/85" : ""}><L id={a} en={b} /></span>
                  </li>
                ))}
              </ul>
              <Link href={p.cta[0]!} className={`btn mt-8 ${p.featured ? "btn-brass" : "btn-ghost"}`}><L id={p.cta[1]!} en={p.cta[2]!} /></Link>
            </div>
          ))}
        </div>
      </Section>
      <Section>
        <H2 id="Kenapa bisa semurah ini" en="Why it can be this cheap" />
        <div className="prose-al mt-6 max-w-3xl">
          <p><L id="Di bank atau dompet digital, memindahkan Rp1.000 saja bisa lebih mahal dari jumlahnya. Di Fiber, pembayaran sekecil itu hampir tidak berbiaya, jadi kami bisa memungut biaya kecil per putaran alih-alih persentase pot." en="On a bank or e-wallet rail, moving Rp1,000 can cost more than the amount itself. On Fiber a payment that small is nearly free, so we can charge a small fee per round instead of a share of the pot." /></p>
          <h3><L id="Contoh: arisan 10 orang, Rp500.000" en="Example: 10 people, Rp500,000" /></h3>
          <p><L id="Pot Rp4.500.000 per putaran (setoran penerima tetap padanya). Biaya Aldgate Rp9.000 per putaran, atau 0,2 persen. Dua belas komunitas dengan sepuluh arisan masing-masing sudah menutup biaya server kami." en="A Rp4,500,000 pot per round (the recipient keeps their own share). The Aldgate fee is Rp9,000 per round, or 0.2 percent. Twelve communities with ten circles each already cover our server costs." /></p>
          <h3><L id="Selama masa uji coba" en="During the pilot" /></h3>
          <p><L id="Semua gratis, di testnet maupun mainnet: Aldgate belum memungut biaya apa pun. Biaya di atas adalah rencana setelah masa uji coba, dan akan diumumkan sebelum berlaku." en="Everything is free, on testnet and on mainnet: Aldgate charges no fee yet. The fee above is the plan for after the pilot, and will be announced before it applies." /></p>
        </div>
      </Section>
      <NextPage href="/faq" id="Pertanyaan umum" en="Common questions" />
    </>
  );
}
