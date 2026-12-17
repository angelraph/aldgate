import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { H2, NextPage, PageHero, Pill, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Keamanan", description: "Siapa memegang apa di Aldgate, apa yang bisa salah, dan apa yang masih simulasi." };

type Status = "live" | "building" | "mock";
const S = ({ s }: { s: Status }) =>
  s === "live" ? <Pill tone="jade"><L id="Berjalan" en="Live" /></Pill> :
  s === "building" ? <Pill tone="brass"><L id="Sedang dibangun" en="In progress" /></Pill> :
  <Pill tone="muted"><L id="Simulasi berlabel" en="Labelled mock" /></Pill>;

const HOLDS: [string, string, string, string][] = [
  ["Anggota", "Member", "Kunci node Fiber-nya sendiri (terkunci passkey di ponsel), saldo salurannya, dan kunci pembuka setorannya.", "Their own Fiber node key (behind a passkey on their phone), their channel balance, and the key that unlocks their share."],
  ["Penerima giliran", "Recipient", "Tagihan tertahan untuk putarannya. Bisa melihat setoran datang, tidak bisa memakainya sebelum lengkap.", "The held invoices for their round. Can see shares arrive, cannot spend them until the round is complete."],
  ["Hub Aldgate", "Aldgate hub", "Hanya meneruskan pembayaran. Tidak pernah melihat kunci pembuka, jadi tidak bisa menyelesaikan apa pun.", "Only forwards payments. Never sees an unlock key, so it cannot settle anything."],
  ["Koordinator Aldgate", "Aldgate coordinator", "Daftar anggota, jadwal putaran, hash pembayaran, catatan berantai. Tidak memegang uang dan tidak memegang kunci node.", "Member list, round schedule, payment hashes, the chained record. Holds no money and no node keys."],
];

const RISKS: [string, string, string, string, Status][] = [
  ["Bendahara atau Aldgate membawa kabur pot", "The treasurer or Aldgate runs with the pot",
    "Tidak mungkin: setiap tagihan diperiksa lewat hub, dan ditolak kalau hash, jumlah, aset, atau node penerimanya tidak cocok dengan penerima giliran.",
    "Not possible: every invoice is checked through the hub and refused if its hash, amount, asset or receiving node does not match the round's recipient.", "live"],
  ["Ada yang bohong bahwa setorannya sudah terkunci", "Someone lies that their share is locked",
    "Setoran baru dihitung terkunci kalau node penyetor dan node penerima sama-sama melaporkannya. Satu pihak berbohong sendirian tidak cukup.",
    "A share only counts as locked when the payer's node and the recipient's node both report it. One side lying alone is not enough.", "live"],
  ["Pot dilepas sebelum semua setor", "The pot is released before everyone paid",
    "Kunci pembuka dibuat dan disimpan oleh node penyetor sendiri. Server hanya melihat hash-nya. Kunci baru dilepas setelah hub menandatangani kesaksian Ed25519 bahwa semua setoran tertahan, dan node penyetor memeriksa tanda tangan itu sendiri. Sekalipun dilepas terlalu cepat, uangnya tetap hanya bisa ke penerima giliran.",
    "Unlock keys are made and kept by each payer's own node. The server only sees hashes. A key is released only after the hub signs an Ed25519 attestation that every share is held, and the payer's node checks that signature itself. Even if released early, the money can still only reach that round's recipient.", "live"],
  ["Penerima awal berhenti setor", "An early recipient stops paying",
    "Jaminan bergulir: setelah menerima, satu setoranmu tetap terkunci. Kalau kamu bolong, jaminan itu menutup pot putaran tersebut. Sudah diuji di CKB testnet: satu anggota menghilang di putaran 2 dan jaminannya membayar pot.",
    "Rolling guarantee: after you receive, one share stays locked. If you skip a round, it covers that round's pot. Tested on CKB testnet: a member vanished in round 2 and their guarantee paid the pot.", "live"],
  ["Penerima offline saat waktunya melunasi", "The recipient is offline at settle time",
    "Tidak perlu online. Setoran menunggu terkunci sampai 13 hari, notifikasi memberi tahu bahwa pot sudah terkumpul, dan dompetnya melunasi begitu Aldgate dibuka. Kalau tidak pernah muncul, tagihan kedaluwarsa dan Fiber mengembalikan uang ke setiap penyetor.",
    "They do not need to be online. Shares wait, locked, for up to 13 days, an alert tells them the pot is ready, and their wallet settles as soon as they open Aldgate. If they never show up, the invoices expire and Fiber returns every payer's money.", "live"],
  ["Anggota lupa setor", "A member forgets to pay",
    "Putaran dibuka sendiri sesuai jadwal dan setiap anggota mendapat notifikasi. Enam jam sebelum tutup, yang belum setor diingatkan lagi. Kalau tetap tidak lengkap, semua setoran kembali dan putaran diulang.",
    "Rounds open on schedule and every member gets an alert. Six hours before the window closes, anyone who has not paid is reminded again. If it is still not complete, every share comes back and the round is redone.", "live"],
  ["Aldgate tutup", "Aldgate shuts down",
    "Uang tidak pernah ada di Aldgate. Setoran yang sedang terkunci kembali sendiri saat kedaluwarsa. Saluran tetap milik anggota dan bisa ditutup ke CKB kapan saja.",
    "The money was never with Aldgate. Locked shares return on their own when they expire. Channels belong to members and can be closed to CKB at any time.", "live"],
  ["Catatan diubah diam-diam", "The record is edited quietly",
    "Setiap kejadian menyimpan hash kejadian sebelumnya. Satu angka berubah, rantainya putus, dan halaman verifikasi langsung menunjukkannya.",
    "Every event stores the previous event's hash. Change one number and the chain breaks, and the verify page shows it at once.", "live"],
];

const LIVE: [string, string, Status][] = [
  ["Tagihan tertahan, pelunasan, pembatalan di CKB testnet", "Hold, settle and cancel on CKB testnet", "live"],
  ["Arisan penuh lewat API koordinator (batal, ulang, 3 putaran lunas)", "Full arisan through the coordinator API (cancel, retry, 3 rounds settled)", "live"],
  ["Pemeriksaan tagihan lewat hub, konfirmasi dua sisi, catatan berantai, kocok", "Invoice checks via the hub, two-sided confirmation, chained record, draw", "live"],
  ["Setoran dalam RUSD (stablecoin dolar di testnet)", "Shares in RUSD (testnet dollar stablecoin)", "building"],
  ["Node Fiber di peramban dengan passkey (/dompet, kata sandi lokal bila passkey tidak didukung)", "Fiber node in the browser with a passkey (/dompet, local password where passkeys are unsupported)", "live"],
  ["Kunci di node penyetor dan kesaksian hub bertanda tangan", "Payer-held keys and signed hub attestation", "live"],
  ["Jaminan bergulir di CKB testnet", "Rolling guarantee on CKB testnet", "live"],
  ["Biaya platform Rp1.000 sebagai pembayaran Fiber sendiri, ikut batal bila putaran batal", "Rp1,000 platform fee as its own Fiber payment, refunded if the round is cancelled", "live"],
  ["Arisan lelang dengan tawaran tertutup di CKB testnet", "Bidding arisan with sealed bids on CKB testnet", "live"],
  ["Jalur masuk otomatis: hub membuka saluran untuk penerima yang belum bisa menerima pot", "Just-in-time inbound: the hub opens a channel for a recipient who cannot receive the pot yet", "live"],
  ["Ruang juri dengan anggota bot di node Fiber sungguhan", "Judge room with bot members on real Fiber nodes", "live"],
  ["Tiga dompet peramban sungguhan menjalankan satu putaran penuh, tanpa bot", "Three real browser wallets ran a full round, no bots", "live"],
  ["Isi saldo uji satu ketukan untuk dompet baru", "One tap test top up for new wallets", "live"],
  ["Jadwal mingguan atau bulanan, putaran dibuka sendiri", "Weekly or monthly schedule, rounds open by themselves", "live"],
  ["Notifikasi ponsel dan pengingat dari bendahara", "Phone alerts and treasurer reminders", "live"],
  ["Bisa dipasang sebagai aplikasi, halaman tanpa sinyal", "Installable app with an offline page", "live"],
  ["Penerima offline melunasi saat kembali (notifikasi, kunci tunggu 13 hari)", "Offline recipient settles on return (alert, 13 day hold)", "live"],
  ["Hub dan koordinator mainnet di server sendiri", "Mainnet hub and coordinator on our own server", "live"],
  ["Arisan 3 putaran di mainnet dengan CKB sungguhan", "A 3 round circle on mainnet with real CKB", "live"],
  ["LSP Fiber v0.11 untuk menampung pembayaran (masih kandidat rilis)", "Fiber v0.11 LSP to buffer payments (still a release candidate)", "building"],
  ["Isi saldo dan tarik ke rupiah (QRIS, bank)", "Top up and cash out in rupiah (QRIS, bank)", "mock"],
  ["Verifikasi nomor lewat SMS atau WhatsApp", "Phone verification by SMS or WhatsApp", "mock"],
  ["Badan hukum koperasi, penyelesaian sengketa", "Cooperative legal wrapper, dispute handling", "mock"],
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Keamanan" eyebrowEn="Security"
        titleId={<>Siapa memegang apa. <span className="text-muted">Tanpa basa-basi.</span></>}
        titleEn={<>Who holds what. <span className="text-muted">Plainly.</span></>}
        leadId="Kami menulis halaman ini untuk orang yang curiga, karena arisan memang pantas dicurigai. Di bawah ada pemegang setiap bagian, setiap cara sesuatu bisa salah, dan status jujur dari setiap fitur."
        leadEn="We wrote this page for suspicious people, because an arisan deserves suspicion. Below: who holds each part, every way something can go wrong, and the honest status of each feature."
      />

      <Section tone="white">
        <H2 id="Pemegang" en="Who holds what" />
        <div className="mt-10 grid gap-4 md:grid-cols-2">
          {HOLDS.map(([a, b, c, d]) => (
            <div key={a} className="rounded-3xl bg-paper p-7">
              <h3 className="text-lg font-bold"><L id={a} en={b} /></h3>
              <p className="mt-3 leading-relaxed text-muted"><L id={c} en={d} /></p>
            </div>
          ))}
        </div>
      </Section>

      <Section>
        <H2 id="Apa yang bisa salah" en="What could go wrong" sub="dan jawabannya." subEn="and the answer." />
        <div className="mt-10 divide-y divide-line overflow-hidden rounded-3xl border border-line bg-white">
          {RISKS.map(([a, b, c, d, s]) => (
            <div key={a} className="grid gap-3 p-6 md:grid-cols-[1fr_1.6fr_auto] md:items-start md:gap-8">
              <h3 className="font-bold"><L id={a} en={b} /></h3>
              <p className="leading-relaxed text-muted"><L id={c} en={d} /></p>
              <div><S s={s} /></div>
            </div>
          ))}
        </div>
      </Section>

      <Section tone="white">
        <H2 id="Yang berjalan, yang sedang dibangun, yang simulasi." en="What's live, what's in progress, what's mocked." />
        <ul className="mt-10 divide-y divide-line rounded-3xl border border-line">
          {LIVE.map(([a, b, s]) => (
            <li key={a} className="flex items-center justify-between gap-4 px-6 py-4">
              <span><L id={a} en={b} /></span>
              <S s={s} />
            </li>
          ))}
        </ul>
        <p className="mt-6 text-sm text-muted">
          <L id="Halaman ini diperbarui setiap kali sebuah fitur pindah status. Riwayatnya ada di halaman Kabar." en="This page is updated whenever a feature changes status. The history is on the Changelog page." />
        </p>
      </Section>

      <Section>
        <H2 id="Soal aturan" en="On regulation" />
        <div className="prose-al mt-6 max-w-3xl">
          <p><L id="Arisan sudah lama menjadi kebiasaan sosial di Indonesia. Peringatan OJK tentang arisan online menyasar skema yang uangnya dikumpulkan dan dipegang satu pihak, lalu diputar atau dijanjikan imbal hasil." en="Arisan is a long-standing social practice in Indonesia. OJK's warnings about online arisan target schemes where one party collects and holds the money, then moves it or promises returns." /></p>
          <p><L id="Aldgate tidak menampung dana, tidak menjanjikan imbal hasil, dan tidak memutar uang. Setiap setoran bergerak langsung dari anggota ke penerima. Mainnet saat ini hanya uji coba kecil dengan CKB, tanpa rupiah. Sebelum melangkah lebih jauh kami akan meminta nasihat hukum, dan rencana jangka panjangnya adalah bekerja lewat koperasi serta mitra pembayaran berizin untuk isi saldo dan penarikan rupiah." en="Aldgate holds no funds, promises no returns and does not move money around. Every share goes straight from member to recipient. Mainnet is a small pilot in CKB for now, with no rupiah. Before going further we will take legal advice, and the long-term plan is to work through a cooperative and licensed payment partners for rupiah top-ups and cash-outs." /></p>
        </div>
      </Section>

      <NextPage href="/bandingkan" id="Bandingkan dengan cara lain" en="Compare with the alternatives" />
    </>
  );
}
