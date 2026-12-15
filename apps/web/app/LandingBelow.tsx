"use client";

// Everything on the landing page below the live numbers. It is one client
// component on purpose: the server sends it a few short props instead of the
// whole element tree, which keeps the landing HTML small. The text is still
// rendered on the server, so it shows before any JavaScript runs.

import Image from "next/image";
import Link from "next/link";
import { L } from "@/lib/lang";
import { CircleViz } from "@/components/CircleViz";
import { Reveal, Spot, WordReveal } from "@/components/motion/Reveal";
import { LiveRound } from "@/components/motion/LiveRound";
import { LazyDotMap, LazyGateBurst } from "@/components/motion/LazyVisuals";
import type { Replay } from "@/lib/evidence";

/** One ledger row, already shortened on the server. */
export type FeedItem = { seq: number; type: string; short: string; detail: string; at: string };

const EVENT_LABEL: Record<string, [string, string, string]> = {
  share_locked: ["Terkunci", "Locked", "text-jade-bright"],
  share_settled: ["Sampai ke penerima", "Delivered", "text-brass"],
  share_refunded: ["Dikembalikan", "Refunded", "text-[#f08080]"],
  round_settled: ["Putaran lunas", "Round settled", "text-brass"],
  round_cancelled: ["Putaran batal, semua kembali", "Round cancelled, all refunded", "text-[#f08080]"],
};

export function LandingBelow({ feed, seed, replay }: { feed: FeedItem[]; seed: string; replay: Replay }) {
  return (
    <>
      {/* LINEAR word-by-word statement */}
      <section className="bg-paper py-24 md:py-36">
        <div className="wrap">
          <p className="eyebrow text-jade"><L id="Kenapa ini penting" en="Why this matters" /></p>
          <WordReveal
            className="mt-6 max-w-5xl text-3xl font-semibold leading-[1.2] tracking-tight sm:text-5xl"
            id="Satu miliar orang menabung lewat arisan, ajo, chama dan tanda. Semuanya bergantung pada satu orang yang memegang uang. Aldgate menghapus orang itu dari tengah, tanpa menghapus arisannya."
            en="A billion people save through arisan, ajo, chama and tanda. All of them depend on one person holding the money. Aldgate takes that person out of the middle, without taking away the arisan."
          />
        </div>
      </section>

      {/* PROBLEM: two ways it breaks */}
      <section className="relative overflow-hidden bg-white py-20 md:py-28">
        <div className="pat-diag absolute right-0 top-0 h-72 w-1/2 text-jade/10 fade-mask-b" />
        <div className="wrap relative">
          <Reveal>
            <p className="eyebrow text-muted"><L id="Masalahnya" en="The problem" /></p>
            <h2 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
              <L id="Arisan rusak dengan dua cara." en="An arisan breaks in two ways." />{" "}
              <span className="text-muted"><L id="Aldgate menutup keduanya." en="Aldgate closes both." /></span>
            </h2>
          </Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <Reveal delay={0}>
              <Problem
                n="01"
                titleId="Bendahara kabur membawa uang." titleEn="The treasurer runs with the pot."
                bodyId="Di Malang, satu arisan online merugikan 350 orang sampai Rp6 miliar. OJK berkali-kali mengingatkan risiko arisan online yang uangnya dipegang satu orang."
                bodyEn="In Malang one online arisan cost 350 people Rp6 billion. Indonesia's regulator OJK keeps warning about online arisan where one person holds the money."
                fixId="Setoran hanya bisa dibayarkan ke penerima giliran. Tidak ada rekening tengah, tidak ada yang bisa dibawa kabur."
                fixEn="A share can only ever pay the person whose turn it is. No middle account, nothing to run away with."
              />
            </Reveal>
            <Reveal delay={120}>
              <Problem
                n="02"
                titleId="Yang sudah dapat, berhenti setor." titleEn="Early winners stop paying."
                bodyId="Penerima giliran awal sudah memegang uangnya. Kalau ia berhenti setor, anggota yang menunggu belakangan yang menanggung."
                bodyEn="Whoever wins early already has the money. If they stop paying, the members still waiting carry the loss."
                fixId="Jaminan bergulir: setelah menerima, satu setoranmu tetap terkunci. Kalau kamu bolong, jaminan itu yang menutup pot."
                fixEn="Rolling guarantee: after you receive, one share stays locked. If you skip, it fills the pot instead."
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* PRODUCT: real app screen replaying the testnet run, Linear settle-in */}
      <section className="relative overflow-hidden bg-forest py-24 text-white md:py-32">
        <div className="pat-grid absolute inset-0 text-white/[0.035] radial-fade" />
        <div className="wrap relative grid items-center gap-16 lg:grid-cols-[1fr_1.05fr]">
          <LiveRound replay={replay} />
          <div>
            <Reveal>
              <p className="eyebrow text-brass"><L id="Cara kerjanya" en="How it settles" /></p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
                <L id="Lunas bersama," en="Settle together," />{" "}
                <span className="font-serif text-[1.12em] font-normal italic text-gold"><L id="atau kembali bersama." en="or refund together." /></span>
              </h2>
            </Reveal>
            <ol className="mt-10 space-y-5">
              {[
                ["Penerima giliran membuat satu tagihan tertahan untuk setiap anggota.", "The recipient's node creates one held invoice per member."],
                ["Anggota menekan Bayar. Uangnya terkunci di jaringan Fiber, belum sampai ke siapa pun.", "Members tap Pay. The money is locked in the Fiber network, not delivered yet."],
                ["Begitu semua terkunci, semua tagihan selesai sekaligus. Pot sampai dalam hitungan detik.", "Once all are locked, every invoice settles at once. The pot lands in seconds."],
                ["Kalau waktu habis dan ada yang belum, semua kuncian dibatalkan. Uang kembali utuh.", "If time runs out with someone missing, every lock is cancelled. Money returns in full."],
              ].map(([id, en], i) => (
                <Reveal key={i} delay={i * 90} as="li" className="glass-dark flex gap-4 rounded-2xl p-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-jade-glow/15 font-mono text-sm text-jade-glow">{i + 1}</span>
                  <p className="pt-1 text-white/80"><L id={id} en={en} /></p>
                </Reveal>
              ))}
            </ol>
            <Link href="/cara-kerja" className="btn btn-brass mt-10"><L id="Penjelasan lengkap" en="Full explanation" /> →</Link>
          </div>
        </div>
      </section>

      {/* BENTO: Stripe cards with real mini UIs and glow borders */}
      <section className="bg-paper py-24 md:py-32">
        <div className="wrap">
          <Reveal>
            <p className="eyebrow text-muted"><L id="Yang hanya ada di Aldgate" en="Only on Aldgate" /></p>
            <h2 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
              <L id="Arisan yang kamu kenal." en="The arisan you know." />{" "}
              <span className="text-muted"><L id="Tanpa bagian yang menakutkan." en="Without the scary part." /></span>
            </h2>
          </Reveal>
          <div className="mt-12 grid gap-4 md:grid-cols-6">
            <BentoCard className="md:col-span-4" tone="jade" titleId="Arisan lelang, tawaran terkunci" titleEn="Bidding arisan, bids locked"
              bodyId="Butuh uang lebih cepat? Tawar potongan untuk maju giliran. Setiap tawaran terkunci; yang menang dibayar, yang kalah kembali dalam sedetik."
              bodyEn="Need it sooner? Bid a discount to jump the queue. Every bid is locked; the winner settles, the rest refund within a second.">
              <div className="mt-6 space-y-2">
                {[["Sari", "Rp60.000", "win"], ["Dewi", "Rp45.000", "back"], ["Rina", "Rp30.000", "back"]].map(([n, v, s]) => (
                  <div key={n} className={`flex items-center justify-between rounded-xl px-4 py-2.5 text-sm ${s === "win" ? "bg-white text-ink" : "bg-white/10 text-white/70"}`}>
                    <span className="font-semibold">{n}</span>
                    <span className="font-mono">{v}</span>
                    <span className={`text-xs font-semibold ${s === "win" ? "text-[#8a6414]" : "text-white/60"}`}>{s === "win" ? <L id="menang, lunas" en="wins, settled" /> : <L id="kembali 0,8 dtk" en="refunded 0.8s" />}</span>
                  </div>
                ))}
              </div>
            </BentoCard>
            <BentoCard className="md:col-span-2" titleId="Kocok yang bisa dicek" titleEn="A draw anyone can check"
              bodyId="Benih undian dikunci di awal, dibuka di akhir. Siapa pun bisa mengulang undiannya."
              bodyEn="The seed is locked at the start, revealed at the end. Anyone can rerun the draw.">
              <div className="hash mt-6 rounded-xl bg-ink p-3 text-[11px] leading-relaxed text-jade-glow">
                commit {seed}<br />
                <span className="text-white/50">sha256(seed) = commit</span> <span className="text-brass">✓</span>
              </div>
            </BentoCard>
            <BentoCard className="md:col-span-2" titleId="Rapor arisan" titleEn="Arisan record"
              bodyId="Riwayat setor tepat waktu yang kamu bawa ke arisan berikutnya."
              bodyEn="Your on-time history, carried to your next circle.">
              <div className="mt-6 grid grid-cols-12 gap-1.5">
                {Array.from({ length: 36 }, (_, i) => (
                  <span key={i} className={`aspect-square rounded-[3px] ${i === 17 ? "bg-brass" : i % 7 === 3 ? "bg-jade/40" : "bg-jade"}`} />
                ))}
              </div>
              <p className="mt-3 text-xs text-muted"><L id="35 dari 36 tepat waktu" en="35 of 36 on time" /></p>
            </BentoCard>
            <BentoCard className="md:col-span-2" tone="brass" titleId="Tanpa frasa rahasia" titleEn="No seed phrase"
              bodyId="Masuk dengan sidik jari atau wajah. Node Fiber berjalan di ponselmu sendiri."
              bodyEn="Sign in with your fingerprint or face. The Fiber node runs on your phone.">
              <svg viewBox="0 0 64 64" className="mt-6 h-16 w-16 text-ink/70" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
                <path d="M20 44c-2-4-3-8-3-12a15 15 0 0 1 30 0c0 4-1 8-3 12" /><path d="M26 48c-2-5-3-10-3-16a9 9 0 0 1 18 0c0 6-1 11-3 16" /><path d="M32 52c-1-6-2-13-2-20a2 2 0 0 1 4 0c0 7-1 14-2 20" />
              </svg>
            </BentoCard>
            <BentoCard className="md:col-span-2" titleId="Langsung dibelanjakan" titleEn="Spend it right away"
              bodyId="Pot bisa langsung diteruskan ke warung anggota atau tagihan sekolah, di menit yang sama."
              bodyEn="Send part of the pot straight to a member's stall or school fees, in the same minute.">
              <div className="mt-6 space-y-2 text-xs">
                {[["Warung Bu Tini", 45], ["SPP sekolah", 35], ["Tabungan", 20]].map(([n, w]) => (
                  <div key={n as string}>
                    <div className="flex justify-between text-muted"><span>{n}</span><span>{w}%</span></div>
                    <div className="mt-1 h-1.5 rounded-full bg-ink/10"><div className="h-full rounded-full bg-jade" style={{ width: `${w}%` }} /></div>
                  </div>
                ))}
              </div>
            </BentoCard>
            <BentoCard className="md:col-span-3" tone="dark" titleId="Bukti di setiap baris" titleEn="Proof on every row"
              bodyId="Setiap setoran punya kode pembayaran. Setelah lunas, ponselmu sendiri memeriksa kuncinya cocok."
              bodyEn="Every share has its payment hash. After settling, your own phone checks the key matches.">
              <div className="mt-6 space-y-1.5">
                {feed.slice(0, 3).map((e) => (
                  <div key={e.seq} className="hash flex items-center justify-between rounded-lg bg-white/5 px-3 py-2 text-[11px] text-white/60">
                    <span>{e.short}</span>
                    <span className="text-jade-glow">sha256 ✓</span>
                  </div>
                ))}
              </div>
            </BentoCard>
            <BentoCard className="md:col-span-3" titleId="Ramah WhatsApp" titleEn="Made for WhatsApp"
              bodyId="Undang lewat tautan, ingatkan yang belum setor dengan satu ketukan, hitung mundur sampai ditutup."
              bodyEn="Invite with a link, nudge whoever hasn't paid with one tap, count down to the close.">
              <div className="mt-6 space-y-2">
                <div className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-[#d9fdd3] px-3 py-2 text-sm">
                  <L id="Bu Sari, tinggal kamu ya. Ditutup 2 jam lagi." en="Bu Sari, you're the last one. Closes in 2 hours." />
                  <span className="ml-2 text-[10px] text-muted">19.02</span>
                </div>
                <div className="w-fit max-w-[85%] rounded-2xl rounded-bl-sm bg-white px-3 py-2 text-sm shadow-sm">
                  <L id="Sudah ya, barusan setor." en="Done, just paid." /> <span className="ml-2 text-[10px] text-muted">19.05</span>
                </div>
              </div>
            </BentoCard>
          </div>
        </div>
      </section>

      {/* WISE BAND with Stripe light burst from the gate */}
      <section className="relative overflow-hidden bg-jade py-24 text-center text-white md:py-32">
        <LazyGateBurst className="pointer-events-none absolute left-1/2 top-[52%] w-[1100px] max-w-none -translate-x-1/2 -translate-y-full opacity-60" />
        <div className="wrap relative">
          <Image src="/brand/mark-256.png" alt="" width={84} height={84} className="mx-auto drop-shadow-[0_10px_40px_rgba(241,199,102,.5)]" />
          <Reveal>
            <p className="display mt-8 text-[11vw] sm:text-7xl lg:text-8xl">
              <L id={<>Semua lunas,<br />atau semua kembali.</>} en={<>All settle,<br />or all go back.</>} />
            </p>
          </Reveal>
          <p className="mx-auto mt-8 max-w-xl text-lg text-white">
            <L id="Tidak ada keadaan di tengah. Janji itu ditegakkan jaringan, bukan janji seseorang." en="There is no in-between. The promise is enforced by the network, not by a person." />
          </p>
          <div className="mx-auto mt-14 max-w-sm"><CircleViz dark /></div>
        </div>
      </section>

      {/* DOT MAP: Stripe dot-matrix, Indonesia */}
      <section className="relative overflow-hidden bg-forest py-24 text-white md:py-32">
        <div className="wrap">
          <div className="grid items-end gap-8 lg:grid-cols-2">
            <Reveal>
              <p className="eyebrow text-brass"><L id="Untuk siapa" en="Who it's for" /></p>
              <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
                <L id="Dari Medan sampai Jayapura," en="From Medan to Jayapura," />{" "}
                <span className="text-white/50"><L id="arisan ada di setiap RT." en="every neighbourhood has an arisan." /></span>
              </h2>
            </Reveal>
            <Reveal delay={120}>
              <p className="text-white/65">
                <L id="Ibu-ibu PKK, teman kantor, pedagang pasar, keluarga besar. Aldgate dibuat untuk mereka: rupiah di layar, tautan WhatsApp, sidik jari. Fiber bekerja di belakang." en="Neighbourhood groups, office friends, market traders, extended families. Aldgate is made for them: rupiah on screen, a WhatsApp link, a fingerprint. Fiber works behind it." />
              </p>
            </Reveal>
          </div>
          <Reveal delay={150}>
            <LazyDotMap className="mt-14 w-full" />
          </Reveal>
        </div>
      </section>

      {/* PROOF FEED */}
      <section className="relative overflow-hidden bg-ink py-24 text-white md:py-32">
        <div className="pat-dots absolute inset-0 text-white/[0.06] radial-fade" />
        <div className="wrap relative grid gap-12 lg:grid-cols-[1fr_1.2fr]">
          <Reveal>
            <p className="eyebrow text-muted-dark"><L id="Bukan simulasi" en="Not a mockup" /></p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
              <L id="Setiap baris adalah pembayaran sungguhan." en="Every row is a real payment." />
            </h2>
            <p className="mt-6 text-white/70">
              <L
                id="Satu arisan penuh di CKB testnet: putaran pertama kurang satu orang lalu dikembalikan, dicoba lagi, lalu tiga putaran lunas ke tiga orang. Catatannya berantai dengan hash, jadi satu perubahan langsung ketahuan."
                en="A full arisan on CKB testnet: round one came up short and was refunded, retried, then three rounds settled to three people. The record is hash-chained, so a single edit shows."
              />
            </p>
            <Link href="/bukti" className="btn btn-brass mt-8"><L id="Buka semua bukti" en="Open all the proof" /> →</Link>
          </Reveal>
          <Reveal delay={120} className="card-dark divide-y divide-line-dark overflow-hidden">
            {feed.map((e) => {
              const [id, en, color] = EVENT_LABEL[e.type] ?? [e.type, e.type, ""];
              return (
                <div key={e.seq} className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-white/[0.03]">
                  <div className="min-w-0">
                    <p className={`text-sm font-semibold ${color}`}><L id={id} en={en} /></p>
                    <p className="hash mt-1 truncate text-white/50">{e.detail}</p>
                  </div>
                  <span className="hash shrink-0 text-white/40">#{e.seq} · {e.at}</span>
                </div>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* CLOSING */}
      <section className="relative overflow-hidden bg-paper py-24 md:py-32">
        <div className="pat-kawung absolute inset-0 opacity-60 radial-fade" />
        <div className="wrap relative text-center">
          <Image src="/brand/mark-256.png" alt="" width={72} height={72} className="mx-auto" />
          <h2 className="mx-auto mt-8 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
            <L id="Mulai arisan yang tidak perlu dipercaya." en="Start an arisan that doesn't need trust." />
          </h2>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <Link href="/buat" className="btn btn-primary"><L id="Buat arisan" en="Start a circle" /> →</Link>
            <Link href="/faq" className="btn btn-ghost"><L id="Pertanyaan umum" en="Questions" /></Link>
          </div>
        </div>
      </section>
    </>
  );
}

function Problem(p: { n: string; titleId: string; titleEn: string; bodyId: string; bodyEn: string; fixId: string; fixEn: string }) {
  return (
    <Spot className="card flex h-full flex-col p-7 sm:p-9">
      <span className="font-mono text-sm text-signal">{p.n}</span>
      <h3 className="mt-4 text-2xl font-bold tracking-tight"><L id={p.titleId} en={p.titleEn} /></h3>
      <p className="mt-3 leading-relaxed text-muted"><L id={p.bodyId} en={p.bodyEn} /></p>
      <div className="mt-auto pt-6">
        <div className="rounded-2xl bg-jade-soft p-5">
          <p className="eyebrow text-jade"><L id="Di Aldgate" en="On Aldgate" /></p>
          <p className="mt-2 leading-relaxed text-ink"><L id={p.fixId} en={p.fixEn} /></p>
        </div>
      </div>
    </Spot>
  );
}

function BentoCard(p: { className?: string; tone?: "jade" | "brass" | "dark"; titleId: string; titleEn: string; bodyId: string; bodyEn: string; children?: React.ReactNode }) {
  const tone =
    p.tone === "jade" ? "bg-gradient-to-br from-[#0e7c66] via-[#0b6a57] to-[#073f33] text-white border-transparent" :
    p.tone === "brass" ? "bg-gradient-to-br from-[#f7e7c1] to-[#ecc979] border-transparent" :
    p.tone === "dark" ? "bg-gradient-to-br from-[#0a2219] to-[#04140c] text-white border-transparent" : "bg-white border-line";
  const sub = p.tone === "jade" || p.tone === "dark" ? "text-white/75" : "text-muted";
  return (
    <Reveal className={p.className}>
      <Spot className={`h-full overflow-hidden rounded-3xl border p-7 transition duration-300 hover:-translate-y-1 hover:shadow-[0_30px_60px_-30px_rgba(4,20,12,.45)] ${tone}`}>
        <h3 className="text-xl font-bold tracking-tight"><L id={p.titleId} en={p.titleEn} /></h3>
        <p className={`mt-3 leading-relaxed ${sub}`}><L id={p.bodyId} en={p.bodyEn} /></p>
        {p.children}
      </Spot>
    </Reveal>
  );
}
