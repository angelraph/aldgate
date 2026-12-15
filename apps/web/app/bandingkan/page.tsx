import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { H2, NextPage, PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Bandingkan", description: "Arisan tunai, kantong arisan bank, arisan di kontrak pintar, dan Aldgate, dibandingkan baris demi baris." };

type Cell = { id: string; en: string; good?: boolean; bad?: boolean };
const c = (id: string, en: string, mood?: "good" | "bad"): Cell => ({ id, en, good: mood === "good", bad: mood === "bad" });

const COLS = [
  ["Tunai ke bendahara", "Cash to a treasurer"],
  ["Kantong arisan bank", "Bank arisan pocket"],
  ["Kontrak pintar", "Smart contract"],
  ["Aldgate", "Aldgate"],
] as const;

const ROWS: { id: string; en: string; cells: Cell[] }[] = [
  { id: "Siapa memegang pot", en: "Who holds the pot", cells: [
    c("Bendahara", "The treasurer", "bad"), c("Bank, atas nama satu orang", "The bank, under one person's name", "bad"), c("Kontrak di blockchain", "A contract on chain"), c("Tidak ada. Langsung ke penerima", "Nobody. Straight to the recipient", "good") ] },
  { id: "Kalau ada yang tidak setor", en: "If someone doesn't pay", cells: [
    c("Bendahara menalangi atau berdebat", "The treasurer covers or argues", "bad"), c("Pot kurang, diurus manual", "Short pot, handled by hand", "bad"), c("Tergantung kontraknya", "Depends on the contract"), c("Semua kembali otomatis, dicoba lagi", "All refunded automatically, retried", "good") ] },
  { id: "Kalau pemenang awal kabur", en: "If an early winner runs", cells: [
    c("Kerugian anggota", "Members lose", "bad"), c("Kerugian anggota", "Members lose", "bad"), c("Kadang ada jaminan", "Sometimes collateral"), c("Jaminan bergulir menutup pot", "Rolling guarantee covers the pot", "good") ] },
  { id: "Bukti siapa sudah setor", en: "Proof of who paid", cells: [
    c("Buku catatan, tangkapan layar", "A notebook, screenshots", "bad"), c("Mutasi rekening pemilik", "The owner's statement"), c("Transaksi publik", "Public transactions"), c("Hash pembayaran per baris, bisa dicek", "Payment hash per row, checkable", "good") ] },
  { id: "Undian adil", en: "Fair draw", cells: [
    c("Kertas digulung", "Rolled paper"), c("Tidak jelas", "Opaque", "bad"), c("Tergantung kontraknya", "Depends on the contract"), c("Kocok yang bisa diulang siapa pun", "A draw anyone can rerun", "good") ] },
  { id: "Biaya per setoran", en: "Cost per share", cells: [
    c("Ongkos transfer bank", "Bank transfer fees"), c("Gratis di satu bank saja", "Free, one bank only"), c("Biaya jaringan tiap setoran dan pengembalian", "Network fee per share and refund", "bad"), c("Rp1.000 per putaran, pengembalian gratis", "Rp1,000 per round, refunds free", "good") ] },
  { id: "Kecepatan pot sampai", en: "How fast the pot lands", cells: [
    c("Saat kumpul, tunai", "At the meet-up, in cash"), c("Instan di bank yang sama", "Instant, same bank"), c("Menunggu blok", "Waits for blocks"), c("Sekitar 3 detik", "About 3 seconds", "good") ] },
  { id: "Anggota beda bank atau negara", en: "Members on other banks or abroad", cells: [
    c("Repot", "Awkward", "bad"), c("Tidak bisa", "Not possible", "bad"), c("Bisa, perlu dompet kripto", "Yes, needs a crypto wallet"), c("Bisa, cukup tautan dan sidik jari", "Yes, a link and a fingerprint", "good") ] },
];

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Bandingkan" eyebrowEn="Compare"
        titleId={<>Empat cara menjalankan arisan. <span className="text-muted">Hanya satu yang tidak butuh orang kepercayaan.</span></>}
        titleEn={<>Four ways to run an arisan. <span className="text-muted">Only one needs no trusted person.</span></>}
      />
      <Section tone="white">
        <div className="-mx-5 overflow-x-auto px-5 md:mx-0 md:px-0">
          <table className="w-full min-w-[820px] border-separate border-spacing-0 text-left">
            <thead>
              <tr>
                <th className="w-48 pb-4" />
                {COLS.map(([id, en], i) => (
                  <th key={en} className={`px-4 pb-4 align-bottom text-sm font-semibold ${i === 3 ? "rounded-t-2xl bg-ink pt-4 text-white" : "text-muted"}`}>
                    <L id={id} en={en} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {ROWS.map((r, ri) => (
                <tr key={r.en}>
                  <th className="border-t border-line py-4 pr-4 align-top text-sm font-semibold"><L id={r.id} en={r.en} /></th>
                  {r.cells.map((cell, i) => (
                    <td
                      key={i}
                      className={`border-t px-4 py-4 align-top text-sm leading-relaxed ${
                        i === 3 ? `border-line-dark bg-ink text-white ${ri === ROWS.length - 1 ? "rounded-b-2xl" : ""}` : "border-line"
                      } ${cell.bad ? "text-signal" : ""}`}
                    >
                      {cell.good && <span className="mr-1.5 text-jade-bright">●</span>}
                      <L id={cell.id} en={cell.en} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>
      <Section>
        <H2 id="Kenapa tidak kontrak pintar saja?" en="Why not just a smart contract?" />
        <div className="prose-al mt-6 max-w-3xl">
          <p><L id="Bulan ini saja ada puluhan proyek arisan di blockchain lain. Semuanya menaruh pot di dalam kontrak, jadi setiap setoran dan setiap pengembalian membayar biaya jaringan, dan uang anggota diam di satu alamat yang bisa diserang." en="This month alone there are dozens of arisan projects on other chains. They all keep the pot inside a contract, so every share and every refund pays a network fee, and members' money sits at one address that can be attacked." /></p>
          <p><L id="Di Aldgate uang tidak pernah berkumpul di satu tempat. Setiap setoran terkunci di saluran Fiber milik anggota sendiri dan hanya bisa berjalan ke penerima giliran. Mengunci dan membatalkan hampir gratis, jadi pengembalian tidak menghukum siapa pun." en="On Aldgate money never pools in one place. Each share is locked in the member's own Fiber channel and can only move to the round's recipient. Locking and cancelling are almost free, so refunds punish nobody." /></p>
        </div>
      </Section>
      <NextPage href="/harga" id="Harga" en="Pricing" />
    </>
  );
}
