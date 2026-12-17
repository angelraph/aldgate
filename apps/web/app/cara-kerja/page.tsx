import type { Metadata } from "next";
import Link from "next/link";
import { L } from "@/lib/lang";
import { CircleViz } from "@/components/CircleViz";
import { LiveRound } from "@/components/motion/LiveRound";
import { replayData } from "@/lib/evidence";
import { Reveal } from "@/components/motion/Reveal";
import { H2, NextPage, PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Cara kerja", description: "Bagaimana Aldgate mengunci setiap setoran untuk penerima giliran dan menyelesaikannya bersama di Fiber Network." };

const STEPS = [
  {
    n: "01", id: "Bendahara membuat arisan", en: "The treasurer starts a circle",
    bodyId: "Nama, setoran per orang dalam rupiah, jumlah anggota, urutan (tetap atau kocok), dan berapa lama waktu setor. Aplikasi langsung mengunci benih undian dan menampilkan sidik jarinya ke semua anggota.",
    bodyEn: "Name, share per person in rupiah, number of members, the order (fixed or drawn), and how long the collection window is. The app locks the draw seed and shows its fingerprint to everyone.",
  },
  {
    n: "02", id: "Anggota bergabung lewat WhatsApp", en: "Members join from WhatsApp",
    bodyId: "Satu tautan undangan. Anggota memasukkan nama dan nomor, lalu membuka kunci dengan sidik jari atau wajah. Node Fiber kecil berjalan di peramban ponselnya. Tidak ada frasa rahasia untuk dicatat.",
    bodyEn: "One invite link. Members enter a name and number, then unlock with a fingerprint or face. A small Fiber node runs in their phone's browser. No seed phrase to write down.",
  },
  {
    n: "03", id: "Penerima giliran membuat tagihan tertahan", en: "The recipient issues held invoices",
    bodyId: "Untuk setiap anggota yang harus setor, node penerima membuat satu tagihan tertahan (hold invoice). Kunci pembukanya dibuat dan disimpan di ponsel masing-masing penyetor, bukan di server kami.",
    bodyEn: "For every member who owes a share, the recipient's node creates one held invoice. The key that unlocks it is made and kept on each payer's own phone, not on our server.",
  },
  {
    n: "04", id: "Anggota menekan Bayar", en: "Members tap Pay",
    bodyId: "Uang berjalan lewat hub Aldgate menuju penerima dan berhenti di sana, terkunci. Penerima melihatnya datang tetapi belum bisa memakainya. Penyetor bisa melihat kuncinya sendiri.",
    bodyEn: "The money travels through the Aldgate hub towards the recipient and stops there, locked. The recipient sees it arrive but cannot use it yet. The payer can see their own lock.",
  },
  {
    n: "05", id: "Lengkap: lunas bersama", en: "Complete: settle together",
    bodyId: "Saat node penerima dan hub sama-sama memastikan setiap setoran sudah terkunci, ponsel para penyetor melepaskan kunci pembukanya. Semua tagihan selesai dalam beberapa detik dan pot sampai ke penerima.",
    bodyEn: "When the recipient's node and the hub both confirm every share is locked, the payers' phones release their keys. Every invoice settles within seconds and the pot lands with the recipient.",
  },
  {
    n: "06", id: "Kurang: kembali bersama", en: "Short: refund together",
    bodyId: "Kalau waktu setor habis dan masih ada yang belum, semua tagihan dibatalkan. Uang setiap orang kembali ke salurannya sendiri, utuh, tanpa biaya. Putaran dicoba lagi dengan penerima yang sama.",
    bodyEn: "If the window closes with someone missing, every invoice is cancelled. Each person's money returns to their own channel, in full, at no cost. The round is retried with the same recipient.",
  },
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Cara kerja" eyebrowEn="How it works"
        titleId={<>Enam langkah. <span className="text-muted">Satu janji: semua atau tidak sama sekali.</span></>}
        titleEn={<>Six steps. <span className="text-muted">One promise: all or nothing.</span></>}
        leadId="Aldgate memakai fitur Fiber Network yang disebut hold invoice: pembayaran yang sudah dikirim tetapi baru selesai ketika kuncinya dibuka. Kami menjalankan satu untuk setiap anggota, lalu membuka semuanya bersama atau membatalkan semuanya bersama."
        leadEn="Aldgate uses a Fiber Network feature called a hold invoice: a payment that has been sent but only completes when its key is revealed. We run one per member, then reveal them all together or cancel them all together."
      />

      <Section tone="white">
        <h2 className="sr-only"><L id="Langkah demi langkah" en="Step by step" /></h2>
        <div className="grid gap-x-10 gap-y-12 md:grid-cols-2 lg:grid-cols-3">
          {STEPS.map((s, i) => (
            <Reveal key={s.n} delay={(i % 3) * 100} className="border-t border-line pt-6">
              <span className="font-mono text-sm text-jade">{s.n}</span>
              <h3 className="mt-3 text-xl font-bold tracking-tight"><L id={s.id} en={s.en} /></h3>
              <p className="mt-3 leading-relaxed text-muted"><L id={s.bodyId} en={s.bodyEn} /></p>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section tone="dark">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <div>
            <H2 id="Tidak ada keadaan di tengah." en="There is no in-between." />
            <p className="mt-6 text-white/70">
              <L
                id="Animasi ini berganti antara dua akhir. Delapan anggota mengunci setoran satu per satu. Kalau yang kedelapan ikut terkunci, gerbang terbuka dan pot sampai. Kalau tidak, semua kembali. Tidak pernah ada setengah pot yang tersangkut di seseorang."
                en="This animation alternates between the two endings. Eight members lock their shares one by one. If the eighth locks, the gate opens and the pot arrives. If not, everything goes back. Half a pot is never stuck with anyone."
              />
            </p>
          </div>
          <CircleViz dark />
        </div>
        <div className="mt-20 grid items-center gap-12 lg:grid-cols-2">
          <LiveRound replay={replayData()} />
          <div>
            <H2 id="Ini putaran sungguhan." en="This is a real round." />
            <p className="mt-6 text-white/70">
              <L id="Layar di samping memutar ulang arisan yang kami jalankan di CKB testnet: nama, hash pembayaran, dan hasil setiap percobaan sesuai catatan aslinya, termasuk percobaan pertama yang dibatalkan." en="The screen alongside replays the arisan we ran on CKB testnet: names, payment hashes and the outcome of each attempt exactly as recorded, including the first attempt that was cancelled." />
            </p>
          </div>
        </div>
      </Section>

      <Section>
        <H2 id="Kenapa ini harus di Fiber." en="Why this needs Fiber." />
        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {[
            ["Kunci yang murah", "Cheap locks", "Mengunci dan membatalkan pembayaran di saluran Fiber hampir gratis. Di blockchain biasa setiap setoran dan setiap pengembalian membayar biaya jaringan.", "Locking and cancelling inside a Fiber channel is almost free. On a normal chain every share and every refund pays a network fee."],
            ["Selesai dalam detik", "Done in seconds", "Dari setoran terakhir sampai pot diterima rata-rata sekitar tiga detik di testnet. Arisan yang ditutup saat kumpul bisa lunas sebelum teh habis.", "From the last share to the pot landing took about three seconds on testnet. A round closed at the monthly meet-up settles before the tea is finished."],
            ["Tidak ada dompet bersama", "No shared wallet", "Tidak ada kontrak yang menampung pot dan tidak ada rekening penampung. Uang berjalan dari setiap anggota langsung ke penerima.", "No contract holds the pot and there is no holding account. Money moves from each member straight to the recipient."],
          ].map(([a, b, c, d]) => (
            <div key={a} className="card p-7">
              <h3 className="text-lg font-bold"><L id={a} en={b} /></h3>
              <p className="mt-3 leading-relaxed text-muted"><L id={c} en={d} /></p>
            </div>
          ))}
        </div>
      </Section>

      <Section tone="white">
        <H2 id="Batas 14 hari, dan cara kami mengaturnya." en="The 14 day limit, and how we handle it." />
        <div className="prose-al mt-6 max-w-3xl">
          <p>
            <L
              id="Fiber hanya mengizinkan pembayaran tertahan paling lama 14 hari. Arisan bulanan tidak perlu menahan uang sebulan penuh: jendela setor dibuka paling lama 12 hari sebelum hari kumpul, dan aplikasi menolak jendela yang lebih panjang. Setiap hop di jaringan Fiber menambah sedikit waktu tahanan, jadi kami menyisakan ruang di bawah batas itu. Kami juga tidak pernah menunggu batas habis; putaran yang kurang dibatalkan lima menit sebelum jendela ditutup."
              en="Fiber only lets a payment stay held for up to 14 days. A monthly arisan does not need to hold money for a month: the collection window opens at most 12 days before the meet-up, and the app refuses longer windows. Each hop on the Fiber network adds a little hold time, so we leave room under the limit. We never wait for the limit either; a short round is cancelled five minutes before the window closes."
            />
          </p>
        </div>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link href="/coba" className="btn btn-primary"><L id="Lihat berjalan" en="Watch it run" /> →</Link>
          <Link href="/keamanan" className="btn btn-ghost"><L id="Siapa memegang apa" en="Who holds what" /></Link>
        </div>
      </Section>

      <NextPage href="/bukti" id="Bukti di testnet" en="Proof on testnet" />
    </>
  );
}
