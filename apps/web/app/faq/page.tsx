import type { Metadata } from "next";
import Link from "next/link";
import { L } from "@/lib/lang";
import { PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Pertanyaan umum", description: "Jawaban singkat tentang Aldgate: uang, keamanan, Fiber, biaya, dan apa yang terjadi kalau ada yang tidak setor." };

const GROUPS: { id: string; en: string; qs: [string, string, string, string][] }[] = [
  {
    id: "Dasar", en: "Basics",
    qs: [
      ["Apa itu Aldgate?", "What is Aldgate?", "Aplikasi arisan di mana setiap setoran terkunci langsung untuk penerima giliran. Semua setoran lunas bersama ketika lengkap, atau kembali bersama kalau tidak. Tidak ada yang memegang pot.", "An arisan app where every share is locked straight for the person whose turn it is. All shares settle together when complete, or go back together when not. Nobody holds the pot."],
      ["Apa bedanya dengan arisan biasa?", "How is it different from a normal arisan?", "Urutan, setoran, dan kumpulnya sama. Yang hilang hanya bagian yang menakutkan: bendahara tidak lagi memegang uang, dan setoran yang tidak lengkap tidak tersangkut di siapa pun.", "The order, the shares and the meet-ups stay the same. Only the scary part goes: the treasurer no longer holds money, and an incomplete round leaves nothing stuck with anyone."],
      ["Saya harus mengerti kripto?", "Do I need to understand crypto?", "Tidak. Kamu melihat rupiah, menekan Bayar, dan membuka kunci dengan sidik jari. Tidak ada frasa rahasia untuk dicatat.", "No. You see rupiah, tap Pay and unlock with your fingerprint. There is no seed phrase to write down."],
      ["Apakah ini sudah memakai uang sungguhan?", "Does this use real money yet?", "Belum. Saat ini Aldgate berjalan di CKB testnet dengan RUSD testnet. Uangnya tidak bernilai, tetapi pembayarannya sungguhan dan bisa diperiksa.", "Not yet. Aldgate runs on CKB testnet with testnet RUSD. The money has no value, but the payments are real and checkable."],
    ],
  },
  {
    id: "Uang dan keamanan", en: "Money and safety",
    qs: [
      ["Siapa yang memegang uang saya?", "Who holds my money?", "Kamu sendiri, di saluran Fiber milikmu, sampai putaran lengkap. Setelah itu uangnya pindah langsung ke penerima giliran.", "You do, in your own Fiber channel, until the round is complete. Then it moves straight to the recipient."],
      ["Bagaimana kalau ada yang tidak setor?", "What if someone doesn't pay?", "Saat waktu setor habis, semua setoran yang sudah terkunci dibatalkan dan kembali utuh ke pemiliknya. Putaran dicoba lagi. Tidak ada yang rugi karena satu orang telat.", "When the window closes, every locked share is cancelled and returned in full. The round is retried. Nobody loses because one person is late."],
      ["Bagaimana kalau penerima awal berhenti setor?", "What if an early winner stops paying?", "Setelah menerima pot, satu setoran mereka tetap terkunci sebagai jaminan bergulir. Kalau mereka bolong, jaminan itu yang masuk ke pot.", "After receiving the pot, one of their shares stays locked as a rolling guarantee. If they skip, that guarantee goes into the pot."],
      ["Bisakah Aldgate mengambil uang saya?", "Can Aldgate take my money?", "Tidak. Setiap tagihan hanya bisa membayar node penerima giliran, dan kami memeriksa itu sebelum kamu diminta membayar. Kunci pembukanya ada di ponselmu, bukan di server kami.", "No. Every invoice can only pay the recipient's node, and we check that before you are asked to pay. The unlock key lives on your phone, not our server."],
      ["Bagaimana kalau Aldgate tutup?", "What if Aldgate shuts down?", "Setoran yang sedang terkunci kembali sendiri saat kedaluwarsa. Saluranmu tetap milikmu dan bisa ditutup ke CKB.", "Locked shares return on their own when they expire. Your channel stays yours and can be closed to CKB."],
    ],
  },
  {
    id: "Fiber dan teknologi", en: "Fiber and the tech",
    qs: [
      ["Apa itu Fiber Network?", "What is Fiber Network?", "Jaringan pembayaran cepat di atas blockchain CKB, mirip Lightning untuk Bitcoin. Pembayaran berjalan di saluran antar node, selesai dalam detik, dan hampir gratis.", "A fast payment network on top of the CKB blockchain, similar to Lightning for Bitcoin. Payments move over channels between nodes, finish in seconds and cost almost nothing."],
      ["Apa itu hold invoice?", "What is a hold invoice?", "Tagihan yang sudah dibayar tetapi baru selesai saat kuncinya dibuka. Sebelum itu uangnya tertahan di jaringan dan bisa dibatalkan kembali ke pembayar.", "An invoice that is paid but only completes when its key is revealed. Until then the money is held in the network and can be cancelled back to the payer."],
      ["Kenapa batas 14 hari?", "Why the 14 day limit?", "Fiber membatasi berapa lama pembayaran boleh tertahan. Aldgate membuka jendela setor paling lama 12 hari sebelum hari kumpul, jadi arisan bulanan tetap bisa.", "Fiber caps how long a payment may be held. Aldgate opens the collection window at most 12 days before the meet-up, so a monthly arisan still works."],
      ["Apakah undiannya adil?", "Is the draw fair?", "Benih undian dikunci dan sidik jarinya ditunjukkan di awal. Setiap putaran juga mencampur kode pembayaran putaran sebelumnya. Di akhir benih dibuka dan siapa pun bisa mengulang undian di halaman Verifikasi.", "The seed is locked and its fingerprint shown at the start. Each round also mixes in the previous round's payment hashes. At the end the seed is revealed and anyone can rerun the draw on the Verify page."],
    ],
  },
  {
    id: "Biaya", en: "Fees",
    qs: [
      ["Berapa biayanya?", "How much does it cost?", "Rp1.000 per anggota per putaran, dibayar sebagai pembayaran tersendiri. Pengembalian gratis.", "Rp1,000 per member per round, paid as its own payment. Refunds are free."],
      ["Ada biaya jaringan?", "Are there network fees?", "Pembayaran lewat hub dikenai biaya penerusan yang sangat kecil, sekitar 0,1 persen di testnet. Itu ditampilkan sebelum kamu membayar.", "Routing through the hub has a tiny forwarding fee, about 0.1 percent on testnet. It is shown before you pay."],
    ],
  },
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="FAQ" eyebrowEn="FAQ"
        titleId={<>Pertanyaan umum. <span className="text-muted">Jawaban pendek.</span></>}
        titleEn={<>Common questions. <span className="text-muted">Short answers.</span></>}
      />
      <Section tone="white">
        <div className="grid gap-12 lg:grid-cols-[220px_1fr]">
          <nav className="hidden lg:block">
            <ul className="sticky top-28 space-y-2 text-sm">
              {GROUPS.map((g) => (
                <li key={g.en}><a href={`#${g.en.toLowerCase().replace(/\s+/g, "-")}`} className="text-muted hover:text-ink"><L id={g.id} en={g.en} /></a></li>
              ))}
            </ul>
          </nav>
          <div className="space-y-14">
            {GROUPS.map((g) => (
              <div key={g.en} id={g.en.toLowerCase().replace(/\s+/g, "-")} className="scroll-mt-28">
                <h2 className="eyebrow text-jade"><L id={g.id} en={g.en} /></h2>
                <div className="mt-4 divide-y divide-line border-y border-line">
                  {g.qs.map(([q, qe, a, ae]) => (
                    <details key={q} className="group py-5">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-6 text-lg font-semibold">
                        <L id={q} en={qe} />
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line text-muted transition group-open:rotate-45">+</span>
                      </summary>
                      <p className="mt-3 max-w-2xl leading-relaxed text-muted"><L id={a} en={ae} /></p>
                    </details>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </Section>
      <Section>
        <div className="flex flex-wrap items-center justify-between gap-6">
          <p className="text-2xl font-bold tracking-tight"><L id="Masih ada pertanyaan?" en="Still have a question?" /></p>
          <div className="flex gap-3">
            <Link href="/keamanan" className="btn btn-ghost"><L id="Keamanan" en="Security" /></Link>
            <Link href="/tentang" className="btn btn-primary"><L id="Hubungi kami" en="Contact us" /></Link>
          </div>
        </div>
      </Section>
    </>
  );
}
