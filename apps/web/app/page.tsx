import Link from "next/link";
import { L } from "@/lib/lang";
import { Calculator } from "@/components/Calculator";
import { CircleViz } from "@/components/CircleViz";
import { LiveStats } from "@/components/LiveStats";
import { recentShareEvents, recordedStats, shortHash } from "@/lib/evidence";

const EVENT_LABEL: Record<string, [string, string, string]> = {
  share_locked: ["Terkunci", "Locked", "text-jade-bright"],
  share_settled: ["Sampai ke penerima", "Delivered", "text-brass"],
  share_refunded: ["Dikembalikan", "Refunded", "text-signal"],
  round_settled: ["Putaran lunas", "Round settled", "text-brass"],
  round_cancelled: ["Putaran batal, semua kembali", "Round cancelled, all refunded", "text-signal"],
};

export default function Home() {
  const stats = recordedStats();
  const feed = recentShareEvents(7);

  return (
    <>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="wrap grid items-center gap-12 py-14 md:py-20 lg:grid-cols-[1.15fr_1fr] lg:gap-16">
          <div className="animate-rise">
            <p className="eyebrow text-jade">
              <L id="Arisan di Fiber Network" en="Rotating savings on Fiber Network" />
            </p>
            <h1 className="display mt-5 text-[13vw] sm:text-7xl lg:text-[5.6rem]">
              <L id={<>Arisan tanpa <span className="text-jade">pegang</span> uang.</>} en={<>Save together. <span className="text-jade">Nobody</span> holds the pot.</>} />
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted sm:text-xl">
              <L
                id={<><b className="font-semibold text-ink">Setiap setoran terkunci untuk penerima giliran.</b> Lunas bersama saat semua sudah setor, atau kembali bersama kalau ada yang tidak setor. Bendahara tidak perlu memegang sepeser pun.</>}
                en={<><b className="font-semibold text-ink">Every share is locked for whoever's turn it is.</b> It settles together once everyone has paid, or refunds together if someone doesn't. The treasurer never touches a rupiah.</>}
              />
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/coba" className="btn btn-primary">
                <L id="Coba dalam 2 menit" en="Try it in 2 minutes" /> →
              </Link>
              <Link href="/cara-kerja" className="btn btn-ghost">
                <L id="Lihat cara kerjanya" en="See how it works" />
              </Link>
            </div>
            <div className="mt-10 grid max-w-lg grid-cols-3 gap-4 border-t border-line pt-6 text-sm">
              <Fact v="0" id="rupiah dipegang bendahara" en="rupiah held by the treasurer" />
              <Fact v="N/N" id="lunas hanya jika semua setor" en="settles only when all have paid" />
              <Fact v="~3s" id="dari setor terakhir ke lunas" en="last share to settled" />
            </div>
          </div>
          <div className="animate-rise [animation-delay:120ms]">
            <Calculator />
          </div>
        </div>
      </section>

      {/* Live numbers */}
      <section className="wrap pb-20">
        <LiveStats recorded={stats} />
      </section>

      {/* The two ways an arisan breaks */}
      <section className="bg-white py-20 md:py-28">
        <div className="wrap">
          <p className="eyebrow text-muted"><L id="Masalahnya" en="The problem" /></p>
          <h2 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            <L id="Arisan rusak dengan dua cara." en="An arisan breaks in two ways." />{" "}
            <span className="text-muted"><L id="Aldgate menutup keduanya." en="Aldgate closes both." /></span>
          </h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <Problem
              n="01"
              titleId="Bendahara kabur membawa uang." titleEn="The treasurer runs with the pot."
              bodyId="Di Malang, satu arisan online merugikan 350 orang sampai Rp6 miliar. OJK berkali-kali mengingatkan risiko arisan online yang uangnya dipegang satu orang."
              bodyEn="In Malang one online arisan cost 350 people Rp6 billion. Indonesia's regulator OJK keeps warning about online arisan where one person holds the money."
              fixId="Di Aldgate setoran hanya bisa dibayarkan ke penerima giliran. Tidak ada rekening tengah, tidak ada yang bisa dibawa kabur."
              fixEn="On Aldgate a share can only ever pay the person whose turn it is. There is no middle account, nothing to run away with."
            />
            <Problem
              n="02"
              titleId="Yang sudah dapat, berhenti setor." titleEn="Early winners stop paying."
              bodyId="Penerima giliran awal sudah memegang uangnya. Kalau ia berhenti setor di putaran berikutnya, anggota yang menunggu belakangan yang menanggung."
              bodyEn="Whoever wins early already has the money. If they stop paying later, the members still waiting carry the loss."
              fixId="Jaminan bergulir: setelah menerima, satu setoranmu tetap terkunci sebagai jaminan. Kalau kamu bolong, jaminan itu yang menutup pot."
              fixEn="Rolling guarantee: after you receive, one of your shares stays locked. If you skip a round, it fills the pot instead."
            />
          </div>
        </div>
      </section>

      {/* How it settles */}
      <section className="bg-ink py-20 text-white md:py-28">
        <div className="wrap grid items-center gap-14 lg:grid-cols-2">
          <div>
            <p className="eyebrow text-muted-dark"><L id="Cara kerjanya" en="How it settles" /></p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
              <L id="Lunas bersama," en="Settle together," /> <span className="font-serif font-normal italic text-brass"><L id="atau kembali bersama." en="or refund together." /></span>
            </h2>
            <ol className="mt-10 space-y-6">
              {[
                ["Penerima giliran membuat satu tagihan tertahan untuk setiap anggota.", "The recipient's node creates one held invoice per member."],
                ["Anggota menekan Bayar. Uangnya terkunci di jaringan Fiber, belum sampai ke siapa pun.", "Members tap Pay. The money is locked in the Fiber network, not delivered to anyone yet."],
                ["Begitu semua terkunci, semua tagihan diselesaikan sekaligus. Pot sampai dalam hitungan detik.", "Once all are locked, every invoice settles at once. The pot lands in seconds."],
                ["Kalau waktu habis dan ada yang belum setor, semua kuncian dibatalkan. Uang setiap orang kembali utuh.", "If time runs out with someone missing, every lock is cancelled. Everyone gets their money back in full."],
              ].map(([id, en], i) => (
                <li key={i} className="flex gap-4">
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line-dark font-mono text-sm text-brass">{i + 1}</span>
                  <p className="pt-1 text-white/80"><L id={id} en={en} /></p>
                </li>
              ))}
            </ol>
            <Link href="/cara-kerja" className="btn btn-brass mt-10">
              <L id="Penjelasan lengkap" en="Full explanation" /> →
            </Link>
          </div>
          <CircleViz dark />
        </div>
      </section>

      {/* Features bento */}
      <section className="py-20 md:py-28">
        <div className="wrap">
          <p className="eyebrow text-muted"><L id="Yang hanya ada di Aldgate" en="Only on Aldgate" /></p>
          <h2 className="mt-4 max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">
            <L id="Arisan yang kamu kenal." en="The arisan you know." />{" "}
            <span className="text-muted"><L id="Tanpa bagian yang menakutkan." en="Without the scary part." /></span>
          </h2>
          <div className="mt-12 grid gap-4 md:grid-cols-6">
            <Bento className="md:col-span-4" tone="jade"
              titleId="Arisan lelang, tawaran terkunci" titleEn="Bidding arisan, bids locked"
              bodyId="Butuh uang lebih cepat? Tawar potongan untuk maju giliran. Setiap tawaran terkunci; yang menang dibayar, yang kalah kembali dalam sedetik. Potongannya dibagi ke anggota lain."
              bodyEn="Need the money sooner? Bid a discount to jump the queue. Every bid is locked; the winner's settles, the rest refund within a second. The discount is shared with the others." />
            <Bento className="md:col-span-2"
              titleId="Kocok yang bisa dicek" titleEn="A draw anyone can check"
              bodyId="Urutan diundi dari benih yang dikunci di awal. Di akhir benih dibuka dan siapa pun bisa mengulang undiannya."
              bodyEn="The order comes from a seed locked in at the start. At the end it is revealed and anyone can rerun the draw." />
            <Bento className="md:col-span-2"
              titleId="Rapor arisan" titleEn="Arisan record"
              bodyId="Riwayat setor tepat waktu yang kamu bawa ke arisan berikutnya. Bukti bahwa kamu bisa dipercaya."
              bodyEn="Your on-time history, carried to your next circle. Proof that you can be trusted." />
            <Bento className="md:col-span-2" tone="brass"
              titleId="Tanpa frasa rahasia" titleEn="No seed phrase"
              bodyId="Masuk dengan sidik jari atau wajah. Node Fiber berjalan di ponselmu sendiri."
              bodyEn="Sign in with your fingerprint or face. The Fiber node runs on your own phone." />
            <Bento className="md:col-span-2"
              titleId="Langsung dibelanjakan" titleEn="Spend it right away"
              bodyId="Pot bisa langsung dibayarkan ke warung anggota atau tagihan, di menit yang sama."
              bodyEn="Send part of the pot straight to a member's stall or a bill, in the same minute." />
            <Bento className="md:col-span-3" tone="dark"
              titleId="Bukti di setiap baris" titleEn="Proof on every row"
              bodyId="Setiap setoran punya kode pembayaran. Setelah lunas, ponselmu sendiri memeriksa kuncinya cocok. Tidak perlu percaya kata-kata kami."
              bodyEn="Every share has its payment hash. After settling, your own phone checks the key matches. You don't have to take our word for it." />
            <Bento className="md:col-span-3"
              titleId="Ramah WhatsApp" titleEn="Made for WhatsApp"
              bodyId="Undang lewat tautan, ingatkan yang belum setor dengan satu ketukan, hitung mundur sampai arisan ditutup."
              bodyEn="Invite with a link, nudge whoever hasn't paid with one tap, count down to the close." />
          </div>
        </div>
      </section>

      {/* Big claim band */}
      <section className="bg-jade py-20 text-center text-white md:py-28">
        <div className="wrap">
          <p className="display text-[11vw] sm:text-7xl lg:text-8xl">
            <L id={<>Semua lunas,<br />atau semua kembali.</>} en={<>All settle,<br />or all go back.</>} />
          </p>
          <p className="mx-auto mt-8 max-w-xl text-lg text-white/80">
            <L id="Tidak ada keadaan di tengah. Itu janji yang ditegakkan jaringan, bukan janji seseorang." en="There is no in-between. That promise is enforced by the network, not by a person." />
          </p>
        </div>
      </section>

      {/* Proof feed */}
      <section className="bg-ink py-20 text-white md:py-28">
        <div className="wrap grid gap-12 lg:grid-cols-[1fr_1.2fr]">
          <div>
            <p className="eyebrow text-muted-dark"><L id="Bukan simulasi" en="Not a mockup" /></p>
            <h2 className="mt-4 text-4xl font-bold tracking-tight sm:text-5xl">
              <L id="Setiap baris adalah pembayaran sungguhan di testnet." en="Every row is a real testnet payment." />
            </h2>
            <p className="mt-6 text-white/70">
              <L
                id="Satu arisan penuh dijalankan di CKB testnet: putaran pertama kurang satu orang lalu dibatalkan dan dikembalikan, dicoba lagi, lalu tiga putaran lunas ke tiga penerima berbeda. Catatannya saling terkait dengan hash, jadi satu perubahan saja langsung ketahuan."
                en="A full arisan ran on CKB testnet: round one came up short and was refunded, retried, then three rounds settled to three different people. The record is hash-chained, so a single edit shows."
              />
            </p>
            <Link href="/bukti" className="btn btn-brass mt-8"><L id="Buka semua bukti" en="Open all the proof" /> →</Link>
          </div>
          <div className="card-dark divide-y divide-line-dark overflow-hidden">
            {feed.map((e) => {
              const [id, en, color] = EVENT_LABEL[e.type] ?? [e.type, e.type, ""];
              const p = e.payload as { paymentHash?: string; round?: number };
              return (
                <div key={e.seq} className="flex items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0">
                    <p className={`text-sm font-semibold ${color}`}><L id={id} en={en} /></p>
                    <p className="hash mt-1 truncate text-white/50">{p.paymentHash ? shortHash(p.paymentHash, 14) : `putaran ${p.round}`}</p>
                  </div>
                  <span className="hash shrink-0 text-white/40">#{e.seq}</span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="py-20 md:py-28">
        <div className="wrap text-center">
          <h2 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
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

function Fact({ v, id, en }: { v: string; id: string; en: string }) {
  return (
    <div>
      <p className="font-mono text-2xl font-bold">{v}</p>
      <p className="mt-1 text-xs leading-snug text-muted"><L id={id} en={en} /></p>
    </div>
  );
}

function Problem(p: { n: string; titleId: string; titleEn: string; bodyId: string; bodyEn: string; fixId: string; fixEn: string }) {
  return (
    <div className="card flex flex-col p-7 sm:p-9">
      <span className="font-mono text-sm text-signal">{p.n}</span>
      <h3 className="mt-4 text-2xl font-bold tracking-tight"><L id={p.titleId} en={p.titleEn} /></h3>
      <p className="mt-3 leading-relaxed text-muted"><L id={p.bodyId} en={p.bodyEn} /></p>
      <div className="mt-6 rounded-2xl bg-jade-soft p-5">
        <p className="eyebrow text-jade"><L id="Di Aldgate" en="On Aldgate" /></p>
        <p className="mt-2 leading-relaxed text-ink"><L id={p.fixId} en={p.fixEn} /></p>
      </div>
    </div>
  );
}

function Bento(p: { className?: string; tone?: "jade" | "brass" | "dark"; titleId: string; titleEn: string; bodyId: string; bodyEn: string }) {
  const tone =
    p.tone === "jade" ? "bg-jade text-white border-transparent" :
    p.tone === "brass" ? "bg-brass-soft border-transparent" :
    p.tone === "dark" ? "bg-ink text-white border-transparent" : "bg-white border-line";
  const sub = p.tone === "jade" || p.tone === "dark" ? "text-white/75" : "text-muted";
  return (
    <div className={`rounded-3xl border p-7 transition duration-300 hover:-translate-y-0.5 ${tone} ${p.className ?? ""}`}>
      <h3 className="text-xl font-bold tracking-tight"><L id={p.titleId} en={p.titleEn} /></h3>
      <p className={`mt-3 leading-relaxed ${sub}`}><L id={p.bodyId} en={p.bodyEn} /></p>
    </div>
  );
}
