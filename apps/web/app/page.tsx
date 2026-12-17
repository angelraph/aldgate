import Link from "next/link";
import { L } from "@/lib/lang";
import { Calculator } from "@/components/Calculator";
import { LiveStats } from "@/components/LiveStats";
import { MAINNET } from "@/lib/chain";
import { Ribbons } from "@/components/motion/Ribbons";
import { HashTicker } from "@/components/motion/HashTicker";
import { LandingBelow, type FeedItem } from "./LandingBelow";
import { recentShareEvents, recordedStats, replayData, shortHash, tickerRows, evidence } from "@/lib/evidence";

export default function Home() {
  const stats = recordedStats();
  const feedItems: FeedItem[] = recentShareEvents(7).map((e) => {
    const p = e.payload as { paymentHash?: string; round?: number };
    return {
      seq: e.seq,
      type: e.type,
      short: shortHash(p.paymentHash ?? e.hash, 12),
      detail: p.paymentHash ? shortHash(p.paymentHash, 14) : `putaran ${p.round}`,
      at: e.at.slice(11, 19),
    };
  });
  const seed = (evidence.ledger.events.find((e) => e.type === "circle_created")!.payload as { seedCommitment: string }).seedCommitment;

  return (
    <>
      {/* HERO: Stripe ribbons + Wise claim type + Wise calculator, on the logo's forest green */}
      <section className="relative overflow-hidden bg-forest text-white">
        <div className="pat-kawung absolute inset-0 opacity-70 fade-mask-b" />
        <div className="glow-jade absolute -left-[280px] -top-[280px] h-[760px] w-[760px]" />
        <div className="glow-brass absolute -right-[200px] top-10 h-[660px] w-[660px]" />
        <Ribbons />
        <div className="wrap relative grid items-center gap-12 pb-10 pt-14 md:pt-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div>
            <Link href="/bukti" className="glass-dark inline-flex animate-rise items-center gap-2 rounded-full px-3 py-1.5 text-xs text-white/80 hover:text-white">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-jade-glow opacity-70" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-jade-glow" />
              </span>
              {MAINNET
                ? <L id="CKB mainnet lewat Fiber Network. Arisan 3 putaran sudah lunas di sini" en="On CKB mainnet over Fiber Network. A 3 round circle has settled here" />
                : <L id="Berjalan di CKB testnet lewat Fiber Network" en="Running on CKB testnet over Fiber Network" />} →
            </Link>
            <h1 className="display mt-6 text-[14vw] sm:text-7xl lg:text-[5.8rem]">
              <L
                id={<>Arisan tanpa <span className="text-gold">pegang</span> uang.</>}
                en={<>Save together. <span className="text-gold">Nobody</span> holds the pot.</>}
              />
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-white/70 sm:text-xl">
              <L
                id={<><b className="font-semibold text-white">Setiap setoran terkunci untuk penerima giliran.</b> Lunas bersama saat semua sudah setor, atau kembali bersama kalau ada yang tidak. Bendahara tidak memegang sepeser pun.</>}
                en={<><b className="font-semibold text-white">Every share is locked for whoever's turn it is.</b> It settles together once everyone has paid, or refunds together if someone doesn't. The treasurer never touches a rupiah.</>}
              />
            </p>
            <div className="mt-8 flex animate-rise flex-wrap gap-3 [animation-delay:240ms]">
              <Link href="/coba" className="btn bg-jade-glow text-forest hover:bg-white">
                <L id="Coba dalam 2 menit" en="Try it in 2 minutes" /> →
              </Link>
              <Link href="/cara-kerja" className="btn glass-dark text-white hover:bg-white/10">
                <L id="Lihat cara kerjanya" en="See how it works" />
              </Link>
            </div>
            <div className="mt-10 grid max-w-lg animate-rise grid-cols-3 gap-4 border-t border-white/10 pt-6 [animation-delay:320ms]">
              <Fact v="Rp0" id="dipegang bendahara" en="held by the treasurer" />
              <Fact v="N/N" id="lunas hanya jika semua setor" en="settles only when all paid" />
              <Fact v={`${stats.medianSettleSeconds.toFixed(1)}s`} id="buka sampai lunas, testnet" en="open to settled, testnet" />
            </div>
          </div>
          <div className="animate-rise [animation-delay:200ms]">
            <div className="animate-float">
              <Calculator />
            </div>
          </div>
        </div>
        <div className="relative pb-2">
          <HashTicker rows={tickerRows()} />
        </div>
      </section>

      {/* STATS BAND: Stripe dark stats with glowing hairlines */}
      <section className="relative bg-forest pb-20 pt-14 text-white">
        <div className="wrap">
          <div className="hairline-glow mb-10" />
          <LiveStats recorded={stats} dark />
        </div>
      </section>

      <LandingBelow feed={feedItems} seed={shortHash(seed, 12)} replay={replayData()} />
    </>
  );
}

function Fact({ v, id, en }: { v: string; id: string; en: string }) {
  return (
    <div>
      <p className="font-mono text-2xl font-bold text-white">{v}</p>
      <p className="mt-1 text-xs leading-snug text-white/55"><L id={id} en={en} /></p>
    </div>
  );
}
