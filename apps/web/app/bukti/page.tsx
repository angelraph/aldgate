import type { Metadata } from "next";
import Link from "next/link";
import { L } from "@/lib/lang";
import { LiveStats } from "@/components/LiveStats";
import { HashTicker } from "@/components/motion/HashTicker";
import { H2, NextPage, PageHero, Pill, Section } from "@/components/Page";
import { evidence, recordedStats, settleSeconds, shortHash, spikeRun, tickerRows } from "@/lib/evidence";
import browserRun from "@/data/browser-ckb.json";
import mainnetRun from "@/data/mainnet-ckb.json";

export const metadata: Metadata = { title: "Bukti", description: "Setiap pembayaran Aldgate yang dijalankan di CKB testnet dan mainnet, dengan hash pembayaran dan catatan yang bisa diperiksa." };

const GH = "https://github.com/angelraph/aldgate/blob/main/docs";
const cap = (r?: string) => (r ? r.charAt(0).toUpperCase() + r.slice(1) : "");
const ckbIn = (base: string, loc: string) => `${(Number(base) / 1e8).toLocaleString(loc)} CKB`;
const ckb = (base: string) => <L id={ckbIn(base, "id-ID")} en={ckbIn(base, "en-US")} />;

type SpikeCase = { decide: string; final: { payer: string; paymentHash: string; payerStatus: string; invoiceStatus: string }[]; citraBefore: string; citraAfter: string; payersBefore: string[]; payersAfter: string[] };

export default function Page() {
  const stats = recordedStats();
  const secs = settleSeconds();
  const s = spikeRun as unknown as Record<string, SpikeCase>;
  const cases: [string, string, string, SpikeCase][] = [
    ["Satu setoran, lalu dilunasi", "One share, then settled", "settle_one", s.settle_one!],
    ["Satu setoran, lalu dibatalkan", "One share, then cancelled", "cancel_one", s.cancel_one!],
    ["Dua setoran bersamaan, lalu dilunasi", "Two shares at once, then settled", "settle_two", s.settle_two!],
  ];
  const steps = evidence.steps as { step: string; recipient?: string; received?: string; attempt?: number; payer?: string; missing?: string; refunded?: boolean; contributions: { memberId: string; paymentHash: string; status: string }[] }[];

  return (
    <>
      <PageHero
        dark
        eyebrowId="Bukti" eyebrowEn="Proof"
        titleId={<>Jangan percaya kami. <span className="text-white/50">Periksa hashnya.</span></>}
        titleEn={<>Don't trust us. <span className="text-white/50">Check the hashes.</span></>}
        leadId="Semua angka di halaman ini berasal dari node Fiber sungguhan (fnn v0.10.1): sebagian besar di CKB testnet, dan satu arisan utuh di CKB mainnet dengan CKB sungguhan. Hasil mentahnya ada di GitHub, dan catatan arisannya bisa kamu periksa sendiri di peramban."
        leadEn="Every number on this page came from real Fiber nodes (fnn v0.10.1): most on CKB testnet, and one whole circle on CKB mainnet with real CKB. The raw results are on GitHub, and you can check the arisan record yourself in your browser."
      >
        <div className="mt-10"><LiveStats recorded={stats} dark /></div>
      </PageHero>
      <div className="bg-forest"><HashTicker rows={tickerRows()} /></div>

      <Section tone="white">
        <p className="eyebrow text-muted"><L id="Uji dasar, 15 Des 2026" en="Base test, 15 Dec 2026" /></p>
        <H2 id="Tahan, lunasi, batalkan." en="Hold, settle, cancel." />
        <p className="mt-4 max-w-2xl text-muted">
          <L id="Empat node: ani dan budi menyetor lewat hub ke citra. Setiap kasus menunjukkan status di kedua sisi dan saldo sebelum serta sesudahnya." en="Four nodes: ani and budi pay through the hub to citra. Each case shows the status on both sides and the balances before and after." />
        </p>
        <div className="mt-10 grid gap-4 lg:grid-cols-3">
          {cases.map(([id, en, key, c]) => (
            <div key={key} className="card p-6">
              <div className="flex items-center justify-between">
                <h3 className="font-bold"><L id={id} en={en} /></h3>
                <Pill tone={c.decide === "settle" ? "brass" : "signal"}>{c.decide === "settle" ? <L id="lunas" en="settled" /> : <L id="kembali" en="refunded" />}</Pill>
              </div>
              {c.final.map((f) => (
                <div key={f.paymentHash} className="mt-4 rounded-xl bg-paper p-3">
                  <p className="hash text-muted">{shortHash(f.paymentHash, 12)}</p>
                  <p className="mt-1 text-sm">{f.payer}: <b>{f.payerStatus}</b> · citra: <b>{f.invoiceStatus}</b></p>
                </div>
              ))}
              <p className="mt-4 text-sm text-muted">citra {ckb(c.citraBefore)} → <b className="text-ink">{ckb(c.citraAfter)}</b></p>
            </div>
          ))}
        </div>
        <a href={`${GH}/spike-results-ckb.json`} className="mt-6 inline-block text-sm font-semibold text-jade underline-offset-4 hover:underline">spike-results-ckb.json ↗</a>
      </Section>

      <Section>
        <p className="eyebrow text-muted"><L id="Satu arisan penuh" en="One complete arisan" /></p>
        <H2 id="Kurang, dibatalkan, dicoba lagi, lalu tiga kali lunas." en="Short, cancelled, retried, then settled three times." />
        <p className="mt-4 max-w-2xl text-muted">
          <L
            id={`Citra, Ani dan Budi, setoran Rp82.500 (5 unit), urutan diundi dengan kocok. Dijalankan lewat API koordinator sungguhan. Waktu dari buka sampai lunas tiap putaran: ${secs.map((x) => x.toFixed(1) + " detik").join(", ")}.`}
            en={`Citra, Ani and Budi, Rp82,500 shares (5 units), order drawn by kocok. Run through the real coordinator API. Open-to-settled per round: ${secs.map((x) => x.toFixed(1) + " s").join(", ")}.`}
          />
        </p>
        <div className="mt-10 space-y-4">
          {steps.map((st) => (
            <div key={st.step} className="card p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-bold">
                  {st.step === "round1_attempt1_cancelled" ? (
                    <L id={`Putaran 1, percobaan 1: ${cap(st.missing)} tidak setor, dibatalkan`} en={`Round 1, attempt 1: ${cap(st.missing)} didn't pay, cancelled`} />
                  ) : (
                    <L id={`${st.step.replace("_settled", "").replace("round", "Putaran ")}: lunas ke ${cap(st.recipient)}`} en={`${st.step.replace("_settled", "").replace("round", "Round ")}: settled to ${cap(st.recipient)}`} />
                  )}
                </h3>
                {st.received ? <Pill tone="brass">+{ckb(st.received)}</Pill> : <Pill tone="signal"><L id={`${cap(st.payer)} kembali utuh`} en={`${cap(st.payer)} refunded in full`} /></Pill>}
              </div>
              <div className="mt-4 grid gap-2 sm:grid-cols-2">
                {st.contributions.map((c) => (
                  <div key={c.paymentHash} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2">
                    <span className="hash truncate text-muted">{shortHash(c.paymentHash, 16)}</span>
                    <Pill tone={c.status === "settled" ? "brass" : c.status === "refunded" ? "signal" : "muted"}>{c.status}</Pill>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
        <a href={`${GH}/e2e-results-ckb.json`} className="mt-6 inline-block text-sm font-semibold text-jade underline-offset-4 hover:underline">e2e-results-ckb.json ↗</a>
      </Section>

      <Section>
        <p className="eyebrow text-muted"><L id="Tiga dompet browser, satu arisan utuh" en="Three browser wallets, one whole circle" /></p>
        <H2 id="Tiga orang, tiga putaran, semua lunas dari browser." en="Three people, three rounds, all settled from the browser." />
        <p className="mt-4 max-w-2xl text-muted">
          <L
            id={`17 Desember, tanpa bot dan tanpa skrip. Setiap anggota menjalankan node Fiber di tab browsernya sendiri (dua di aldgate-five.vercel.app, satu lokal), diisi dengan tombol isi saldo uji. Bendahara membuat arisan di situs, dua lainnya bergabung lewat kode undangan, lalu setiap putaran dibayar dengan satu tombol dan diselesaikan oleh node penerima. Jaminan bergulir dikunci tiap putaran dan dikembalikan semua di akhir. ${browserRun.ledger.events.length} kejadian, ${browserRun.attestations.length} tanda tangan hub.`}
            en={`17 December, no bots and no scripts. Every member ran a Fiber node in their own browser tab (two on aldgate-five.vercel.app, one local), funded by the test top up button. The treasurer created the circle on the site, the other two joined with the invite code, then each round was paid with one tap and settled by the recipient's node. The rolling guarantee was locked every round and all of it was released at the end. ${browserRun.ledger.events.length} events, ${browserRun.attestations.length} hub signatures.`}
          />
        </p>
        <div className="mt-10 space-y-4">
          {browserRun.circle.rounds.map((r) => {
            const name = (id: string) => browserRun.circle.members.find((m) => m.id === id)?.displayName ?? id;
            const secs = r.opensAt && r.settledAt ? Math.round((Date.parse(r.settledAt) - Date.parse(r.opensAt)) / 1000) : 0;
            return (
              <div key={r.id} className="card p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-lg font-bold"><L id={`Putaran ${r.number}: lunas ke ${name(r.recipientId)}`} en={`Round ${r.number}: settled to ${name(r.recipientId)}`} /></h3>
                  <Pill tone="brass"><L id={`${secs} detik dari buka sampai lunas`} en={`${secs} s from open to settled`} /></Pill>
                </div>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {r.contributions.map((c) => (
                    <div key={c.paymentHash} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2">
                      <span className="text-sm">{name(c.memberId)}</span>
                      <span className="hash truncate text-muted">{shortHash(c.paymentHash, 12)}</span>
                      <Pill tone="brass">{c.status}</Pill>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-6 flex flex-wrap gap-6 text-sm font-semibold">
          <a href={`${GH}/e2e-results-browser-ckb.json`} className="text-jade underline-offset-4 hover:underline">e2e-results-browser-ckb.json ↗</a>
          <Link href={`/l/${browserRun.circle.id}`} className="text-jade underline-offset-4 hover:underline"><L id="Buka arisannya" en="Open the circle" /> →</Link>
        </div>
      </Section>

      <Section>
        <p className="eyebrow text-muted"><L id="CKB mainnet, uang sungguhan" en="CKB mainnet, real money" /></p>
        <H2 id="Arisan yang sama, dengan CKB sungguhan." en="The same circle, with real CKB." />
        <p className="mt-4 max-w-2xl text-muted">
          <L
            id={`17 Desember di aldgate-mainnet.vercel.app. Bendahara memakai dompet browsernya sendiri; dua anggota lain adalah dompet browser yang dijalankan tim dengan skrip. Setiap dompet membuka channel ${"150"} CKB ke hub mainnet, setoran 2 CKB, tiga putaran lunas, dan jaminan bergulir dikunci lalu dikembalikan. ${mainnetRun.ledger.events.length} kejadian, ${mainnetRun.attestations.length} tanda tangan hub.`}
            en={`17 December on aldgate-mainnet.vercel.app. The treasurer used their own browser wallet; the other two members were browser wallets the team ran with a script. Each wallet opened a 150 CKB channel to the mainnet hub, shares were 2 CKB, all three rounds settled, and the rolling guarantee was locked and released. ${mainnetRun.ledger.events.length} events, ${mainnetRun.attestations.length} hub signatures.`}
          />
        </p>
        <div className="mt-10 space-y-4">
          {mainnetRun.circle.rounds.map((r) => {
            const name = (id: string) => mainnetRun.circle.members.find((m) => m.id === id)?.displayName ?? id;
            return (
              <div key={r.id} className="card p-6">
                <h3 className="text-lg font-bold"><L id={`Putaran ${r.number}: lunas ke ${name(r.recipientId)}`} en={`Round ${r.number}: settled to ${name(r.recipientId)}`} /></h3>
                <div className="mt-4 grid gap-2 sm:grid-cols-2">
                  {r.contributions.map((c) => (
                    <div key={c.paymentHash} className="flex items-center justify-between gap-3 rounded-xl bg-paper px-3 py-2">
                      <span className="text-sm">{name(c.memberId)}</span>
                      <span className="hash truncate text-muted">{shortHash(c.paymentHash ?? "", 12)}</span>
                      <Pill tone="brass">{c.status}</Pill>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-6 flex flex-wrap gap-6 text-sm font-semibold">
          <a href={`${GH}/e2e-results-mainnet-ckb.json`} className="text-jade underline-offset-4 hover:underline">e2e-results-mainnet-ckb.json ↗</a>
          <a href={`https://aldgate-mainnet.vercel.app/l/${mainnetRun.circle.id}`} className="text-jade underline-offset-4 hover:underline"><L id="Buka arisannya di mainnet" en="Open the circle on mainnet" /> →</a>
        </div>
      </Section>

      <Section tone="dark">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <p className="eyebrow text-muted-dark"><L id="Catatan berantai" en="Chained record" /></p>
            <H2 id={`${evidence.ledger.events.length} kejadian, setiap satu mengunci yang sebelumnya.`} en={`${evidence.ledger.events.length} events, each sealing the one before.`} />
          </div>
          <Link href="/verifikasi" className="btn btn-brass"><L id="Periksa sendiri" en="Check it yourself" /> →</Link>
        </div>
        <div className="mt-10 max-h-[560px] overflow-auto rounded-3xl border border-line-dark">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="sticky top-0 bg-ink-3 text-muted-dark">
              <tr>
                <th className="px-4 py-3 font-medium">#</th>
                <th className="px-4 py-3 font-medium"><L id="Kejadian" en="Event" /></th>
                <th className="px-4 py-3 font-medium"><L id="Waktu (UTC)" en="Time (UTC)" /></th>
                <th className="px-4 py-3 font-medium">Hash</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-dark">
              {evidence.ledger.events.map((e) => (
                <tr key={e.seq} className="text-white/80">
                  <td className="hash px-4 py-2.5 text-white/40">{e.seq}</td>
                  <td className="px-4 py-2.5 font-medium">{e.type}</td>
                  <td className="hash px-4 py-2.5 text-white/50">{e.at.slice(11, 19)}</td>
                  <td className="hash px-4 py-2.5 text-white/50">{e.hash.slice(0, 16)}…</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <NextPage href="/keamanan" id="Siapa memegang apa" en="Who holds what" />
    </>
  );
}
