import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { H2, NextPage, PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Developer", description: "Arsitektur Aldgate, API koordinator, dan cara menjalankannya sendiri di CKB testnet." };

const ROUTES: [string, string, string, string][] = [
  ["POST", "/circles", "Buat arisan, kembalikan kode undangan dan token bendahara", "Create a circle, returns invite code and treasurer token"],
  ["POST", "/invites/:code/join", "Bergabung, kirim pubkey node Fiber anggota", "Join, sends the member's Fiber node pubkey"],
  ["POST", "/circle/start", "Kunci anggota, komit benih undian", "Lock membership, commit the draw seed"],
  ["POST", "/round/open", "Buka jendela setor untuk putaran berikutnya", "Open the collection window for the next round"],
  ["GET", "/round/invoice-requests", "Penerima: hash yang harus dibuatkan tagihan tertahan", "Recipient: hashes that need held invoices"],
  ["POST", "/contributions/:id/invoice", "Penerima mengirim tagihan; diperiksa lewat hub", "Recipient submits an invoice; checked via the hub"],
  ["POST", "/contributions/:id/payer-status", "Penyetor melaporkan pembayaran Inflight", "Payer reports the payment Inflight"],
  ["POST", "/contributions/:id/receiver-status", "Penerima melaporkan tagihan Received", "Recipient reports the invoice Received"],
  ["POST", "/round/release", "Lepas kunci saat semua terkonfirmasi dua sisi", "Release keys once everything is confirmed both ways"],
  ["GET", "/round/cancel-list", "Hash yang harus dibatalkan setelah waktu habis", "Hashes to cancel after the window closes"],
  ["GET", "/circles/:id/ledger", "Catatan berantai lengkap", "The full chained record"],
  ["GET", "/ws?circle=", "Kabar langsung lewat WebSocket", "Live updates over WebSocket"],
  ["POST", "/route/hints", "Hop terakhir dari hub ke penerima, agar anggota baru langsung bisa dibayar", "The last hop from the hub to the payee, so a new member can be paid at once"],
  ["GET", "/push/key", "Kunci publik VAPID untuk notifikasi", "VAPID public key for alerts"],
  ["POST", "/push/subscribe", "Anggota mendaftarkan perangkat untuk notifikasi", "A member registers a device for alerts"],
  ["POST", "/push/remind/:memberId", "Bendahara mengirim pengingat ke ponsel anggota", "The treasurer sends a reminder to a member's phone"],
  ["POST", "/testnet/topup", "Testnet: cadangan on chain, saluran dari hub, lalu 200 CKB uji lewat Fiber", "Testnet: on chain reserve, a channel from the hub, then 200 test CKB over Fiber"],
];

export default function Page() {
  return (
    <>
      <PageHero
        dark
        eyebrowId="Developer" eyebrowEn="Developers"
        titleId={<>Dibangun terbuka <span className="text-white/50">di atas Fiber.</span></>}
        titleEn={<>Built in the open <span className="text-white/50">on Fiber.</span></>}
        leadId="Monorepo TypeScript: satu paket Fiber bersama, koordinator Fastify, aplikasi web Next.js, dan skrip yang menjalankan semuanya di CKB testnet."
        leadEn="A TypeScript monorepo: a shared Fiber package, a Fastify coordinator, a Next.js web app, and scripts that run it all on CKB testnet."
      >
        <a href="https://github.com/angelraph/aldgate" className="btn btn-brass mt-8">GitHub ↗</a>
      </PageHero>

      <Section tone="white">
        <H2 id="Arsitektur" en="Architecture" />
        <div className="mt-10 grid gap-4 md:grid-cols-4">
          {[
            ["Ponsel anggota", "Member's phone", "Node Fiber di peramban, passkey, MemberAgent. Membuat dan menyimpan kunci pembuka.", "Fiber node in the browser, passkey, MemberAgent. Makes and keeps the unlock key."],
            ["Hub Aldgate", "Aldgate hub", "fnn v0.10.1, saluran ke semua anggota, meneruskan pembayaran, bersaksi atas tahanan.", "fnn v0.10.1, channels to every member, forwards payments, attests held payments."],
            ["Notifikasi", "Alerts", "Web Push dari koordinator, membaca catatan berantai. Penerima yang offline diberi tahu dan melunasi saat kembali.", "Web Push from the coordinator, driven by the chained record. An offline recipient is told and settles on return."],
            ["Koordinator", "Coordinator", "Fastify, Postgres, catatan berantai, jadwal putaran. Hanya menyimpan hash, tidak memegang uang.", "Fastify, Postgres, chained record, round schedule. Stores hashes only, holds no money."],
          ].map(([a, b, c, d], i) => (
            <div key={a} className="relative rounded-3xl bg-paper p-6">
              <span className="font-mono text-xs text-jade">0{i + 1}</span>
              <h3 className="mt-2 font-bold"><L id={a} en={b} /></h3>
              <p className="mt-2 text-sm leading-relaxed text-muted"><L id={c} en={d} /></p>
            </div>
          ))}
        </div>
        <pre className="hash mt-8 overflow-x-auto rounded-3xl bg-ink p-6 text-[13px] leading-relaxed text-white/80">{`packages/fiber     units, hold invoices, round state machine, kocok draw, MemberAgent
apps/coordinator   Fastify API, Drizzle + Postgres/PGlite, hash-chained ledger
apps/web           this site and the app screens (Next.js, Tailwind)
scripts            node setup, testnet spike, full-circle e2e
infra/server       one shot VPS setup, deploy, mainnet stack, withdraw`}</pre>
      </Section>

      <Section>
        <H2 id="API koordinator" en="Coordinator API" />
        <div className="mt-8 overflow-x-auto rounded-3xl border border-line bg-white">
          <table className="w-full min-w-[640px] text-left text-sm">
            <tbody className="divide-y divide-line">
              {ROUTES.map(([m, p, a, b]) => (
                <tr key={p + m}>
                  <td className="w-20 px-5 py-3"><span className={`hash font-semibold ${m === "GET" ? "text-jade" : "text-[#8a6414]"}`}>{m}</span></td>
                  <td className="hash px-5 py-3">{p}</td>
                  <td className="px-5 py-3 text-muted"><L id={a} en={b} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section tone="white">
        <H2 id="Jalankan sendiri" en="Run it yourself" />
        <pre className="hash mt-8 overflow-x-auto rounded-3xl bg-ink p-6 text-[13px] leading-relaxed text-white/80">{`git clone https://github.com/angelraph/aldgate && cd aldgate
pnpm install
pnpm -r test                         # fiber 28 tests, coordinator 26 tests

node scripts/setup-nodes.mjs         # configs + keys for hub, ani, budi, citra
scripts/node.sh hub                  # one terminal per node
# fund each node from the CKB testnet faucet, then:
cd scripts && npx tsx spike.ts ckb   # hold, settle, cancel
npx tsx e2e-round.ts ckb             # a full arisan, writes docs/e2e-results-ckb.json`}</pre>
      </Section>
      <NextPage href="/verifikasi" id="Periksa catatan dan undian" en="Check the record and the draw" />
    </>
  );
}
