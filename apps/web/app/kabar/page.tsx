import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { PageHero, Pill, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Kabar", description: "Catatan perubahan Aldgate, dari uji pertama di testnet sampai hari ini." };

const ENTRIES: { date: string; tag: [string, string, "jade" | "brass" | "muted"]; id: string; en: string; points: [string, string][] }[] = [
  {
    date: "15 Des 2026, 19:00", tag: ["Aplikasi", "App", "jade"],
    id: "Jadwal, notifikasi, dan aplikasi di layar utama", en: "Schedules, phone alerts and a home screen app",
    points: [
      ["Bendahara memilih mingguan atau bulanan dan tanggal kumpul pertama. Setiap putaran dibuka sendiri satu jendela setor sebelum kumpul", "The treasurer picks weekly or monthly and the first meeting date. Each round opens by itself one collection window before the meeting"],
      ["Notifikasi saat waktunya setor, saat pot terkumpul, saat lunas atau kembali, dan enam jam sebelum tutup bagi yang belum setor. Diuji sampai muncul di PC Windows", "Alerts when it is time to pay, when the pot is ready, when a round pays out or refunds, and six hours before closing for anyone who has not paid. Tested until it showed on a Windows PC"],
      ["Tombol Ingatkan bendahara sampai ke ponsel anggota sekaligus membuka WhatsApp", "The treasurer's Remind button reaches the member's phone and opens WhatsApp too"],
      ["Bisa dipasang ke layar utama, dan tanpa sinyal tetap terbuka ke halaman yang menjelaskan uang terkunci tetap aman", "Installs to the home screen, and without signal opens a page that explains locked money stays safe"],
      ["Situs memakai bahasa Inggris untuk peramban yang bukan bahasa Indonesia", "The site opens in English for browsers that are not set to Indonesian"],
    ],
  },
  {
    date: "15 Des 2026, 14:00", tag: ["Protokol", "Protocol", "jade"],
    id: "Tiga dompet peramban, satu putaran penuh, tanpa bot", en: "Three browser wallets, one full round, no bots",
    points: [
      ["Tiga dompet di tiga tab peramban membuat dan bergabung ke arisan lewat situs, dua membayar dengan satu ketukan, dan peramban penerima melunasi pot sendiri: 200 menjadi 206,06 CKB", "Three wallets in three browser tabs created and joined a circle through the site, two paid with one tap, and the recipient's browser settled the pot by itself: 200 to 206.06 CKB"],
      ["Isi saldo uji satu ketukan: Aldgate mengirim cadangan on chain, hub membuka saluran, dan 200 CKB uji tiba lewat Fiber dalam sekitar dua menit", "One tap test top up: Aldgate sends the on chain reserve, the hub opens a channel, and 200 test CKB arrive over Fiber in about two minutes"],
      ["Hub memberi tahu dompet penyetor hop terakhir ke penerima, sehingga anggota yang salurannya baru dibuka langsung bisa dibayar", "The hub tells the paying wallet the last hop to the payee, so a member whose channel just opened can be paid at once"],
      ["Saluran yang macet setelah halaman dimuat ulang tersambung ulang sendiri ke hub", "A channel stuck after a page reload reconnects to the hub by itself"],
      ["Hub dan koordinator mainnet berjalan di server sendiri, terpisah dari testnet. Dana mainnet hanya ada di dompet anggota dan bisa ditarik kapan saja", "A mainnet hub and coordinator run on our own server, apart from testnet. Mainnet money only sits in members' wallets and can be withdrawn any time"],
    ],
  },
  {
    date: "15 Des 2026, 13:00", tag: ["Dompet", "Wallet", "jade"],
    id: "Node Fiber di browser, dibuka dengan passkey", en: "A Fiber node in the browser, opened with a passkey",
    points: [
      ["Halaman /dompet menjalankan node Fiber testnet sungguhan di tab peramban dan langsung terhubung ke peer testnet publik", "The /dompet page runs a real Fiber testnet node in the browser tab and connects to public testnet peers"],
      ["Kunci node dibuka dengan passkey, tanpa frasa rahasia. Peramban tanpa dukungan passkey memakai kata sandi lokal", "Node keys open with a passkey, no seed phrase. Browsers without passkey support use a local password"],
      ["Kunci publik node otomatis terisi saat membuat atau bergabung ke arisan", "The node's public key fills itself in when you start or join a circle"],
    ],
  },
  {
    date: "15 Des 2026, 07:20", tag: ["Protokol", "Protocol", "jade"],
    id: "Lelang, jalur masuk otomatis, ruang juri", en: "Lelang, just-in-time inbound, judge room",
    points: [
      ["Arisan lelang di testnet: tawaran tertutup Budi 1 CKB menang, kedua penyetor membayar 4,5 bukan 5", "Bidding arisan on testnet: Budi's sealed bid of 1 CKB won, both payers paid 4.5 instead of 5"],
      ["Ani hanya bisa menerima 9,70 CKB, potnya 10. Hub membuka saluran baru dalam 101 detik dan pot tetap sampai", "Ani could only receive 9.70 CKB against a 10 CKB pot. The hub opened a new channel in 101 seconds and the pot still arrived"],
      ["Ruang juri: tiga anggota bot dengan node sendiri, kursimu membayar dari dompet demo; lunas 5 detik setelah Bayar", "Judge room: three bot members with their own nodes, your seat pays from a demo wallet; settled 5 seconds after Pay"],
    ],
  },
  {
    date: "15 Des 2026, 04:30", tag: ["Situs", "Site", "brass"],
    id: "Coba, verifikasi, survei, buat arisan", en: "Try it, verify, survey, start a circle",
    points: [
      ["Ruang coba dengan empat anggota bot dan tombol 'ada yang menghilang'", "Try room with four bot members and a 'someone vanishes' switch"],
      ["Pemeriksa di peramban: rantai catatan, benih undian, dan setiap kocok, plus tombol curang", "In-browser checker: record chain, draw seed and every draw, plus a cheat button"],
      ["Survei tanpa nama dan perencana arisan dengan undangan WhatsApp", "Anonymous survey and a circle planner with a WhatsApp invite"],
    ],
  },
  {
    date: "15 Des 2026, 03:56", tag: ["Protokol", "Protocol", "jade"],
    id: "Jaminan bergulir dan saksi hub, diuji di testnet", en: "Rolling guarantee and hub witness, run on testnet",
    points: [
      ["Kunci pembuka sekarang dibuat node penyetor; server hanya menyimpan hash", "Unlock keys are now made by the payer's node; the server keeps only hashes"],
      ["Hub menandatangani kesaksian Ed25519 bahwa setiap setoran tertahan, sebelum ada kunci yang dilepas", "The hub signs an Ed25519 attestation that every share is held before any key is released"],
      ["Di putaran 2 satu anggota menghilang; jaminannya membayar pot dan putaran tetap lunas", "In round 2 one member vanished; their guarantee paid the pot and the round still settled"],
      ["Biaya Rp1.000 per putaran dibayar sebagai pembayaran Fiber terpisah; 5 lunas, 1 hangus", "A Rp1,000 per round fee paid as its own Fiber payment; 5 settled, 1 lapsed"],
      ["Arisan lelang dengan tawaran tertutup selesai dan lulus uji", "Bidding arisan with sealed bids built and passing tests"],
      ["Endpoint bukti dan rapor anggota, serta lingkaran baru di halaman verifikasi", "Evidence and member report endpoints, plus a new circle on the verify page"],
    ],
  },
  {
    date: "15 Des 2026, 03:14", tag: ["Protokol", "Protocol", "jade"],
    id: "Arisan dengan kocok di CKB testnet", en: "A drawn-order arisan on CKB testnet",
    points: [
      ["Urutan diundi dari benih yang dikomit, entropi dari pembayaran putaran sebelumnya", "Order drawn from a committed seed, entropy from the previous round's payments"],
      ["Batal dan kembali di percobaan pertama, lalu tiga putaran lunas", "Cancelled and refunded on the first attempt, then three rounds settled"],
      ["Benih dibuka di akhir; ketiga undian bisa diulang di halaman Verifikasi", "Seed revealed at the end; all three draws can be rerun on the Verify page"],
    ],
  },
  {
    date: "15 Des 2026, 03:00", tag: ["Situs", "Site", "brass"],
    id: "Situs publik dan semua halaman", en: "Public site and every page",
    points: [
      ["Halaman utama dengan kalkulator, angka langsung, dan umpan pembayaran testnet", "Landing with calculator, live numbers and the testnet payment feed"],
      ["Halaman cara kerja, bukti, keamanan, bandingkan, harga, FAQ, developer", "How it works, proof, security, compare, pricing, FAQ and developer pages"],
      ["Pemeriksa catatan dan undian di peramban", "Record and draw checker in the browser"],
    ],
  },
  {
    date: "15 Des 2026, 01:56", tag: ["Protokol", "Protocol", "jade"],
    id: "Satu arisan penuh di CKB testnet", en: "A complete arisan on CKB testnet",
    points: [
      ["Koordinator dengan pemeriksaan tagihan lewat hub dan konfirmasi dua sisi", "Coordinator with invoice checks via the hub and two-sided confirmation"],
      ["Putaran kurang dibatalkan dan dikembalikan, lalu dicoba ulang", "A short round cancelled and refunded, then retried"],
      ["Tiga putaran lunas ke tiga penerima, 44 kejadian tercatat berantai", "Three rounds settled to three recipients, 44 chained events"],
    ],
  },
  {
    date: "15 Des 2026, 01:47", tag: ["Protokol", "Protocol", "jade"],
    id: "Uji dasar hold invoice", en: "Hold invoice base test",
    points: [
      ["Empat node fnn v0.10.1 dengan saluran sungguhan", "Four fnn v0.10.1 nodes with real channels"],
      ["Tahan lalu lunasi, tahan lalu batalkan, dua tahanan bersamaan", "Hold then settle, hold then cancel, two holds at once"],
    ],
  },
  {
    date: "Berikutnya", tag: ["Rencana", "Planned", "muted"],
    id: "Yang sedang dikerjakan", en: "In progress",
    points: [
      ["Setoran dalam RUSD", "Shares in RUSD"],
      ["Kunci di ponsel penyetor dan kesaksian hub", "Payer-held keys and hub attestation"],
      ["Jaminan bergulir dan arisan lelang", "Rolling guarantee and bidding arisan"],
      ["Node di peramban dengan passkey, ruang uji untuk juri", "Browser node with passkey, judge test room"],
    ],
  },
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Kabar" eyebrowEn="Changelog"
        titleId={<>Apa yang baru. <span className="text-muted">Dengan tanggalnya.</span></>}
        titleEn={<>What's new. <span className="text-muted">With dates.</span></>}
      />
      <Section tone="white">
        <ol className="relative space-y-14 border-l border-line pl-8 md:ml-40">
          {ENTRIES.map((e) => (
            <li key={e.id} className="relative">
              <span className="absolute -left-[37px] top-1.5 h-3 w-3 rounded-full border-2 border-white bg-jade" />
              <p className="font-mono text-sm text-muted md:absolute md:-left-48 md:top-0 md:w-36 md:text-right">{e.date}</p>
              <div className="mt-2 md:mt-0"><Pill tone={e.tag[2]}><L id={e.tag[0]} en={e.tag[1]} /></Pill></div>
              <h2 className="mt-3 text-2xl font-bold tracking-tight"><L id={e.id} en={e.en} /></h2>
              <ul className="mt-4 space-y-2 text-muted">
                {e.points.map(([a, b]) => <li key={a} className="flex gap-3"><span className="text-jade">·</span><L id={a} en={b} /></li>)}
              </ul>
            </li>
          ))}
        </ol>
      </Section>
    </>
  );
}
