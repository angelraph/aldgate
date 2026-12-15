"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { L } from "@/lib/lang";
import { evidence } from "@/lib/evidence";
import { checkAttestations, checkChain, checkSeedAndDraws, type AttestationRow, type ChainRow, type DrawRow, type LedgerEvent } from "@/lib/verify";

type Source = { circleId: string; events: LedgerEvent[] };
import { TESTNET_API as API } from "@/lib/chain";

export function Verifier() {
  const recorded: Source = useMemo(
    () => ({ circleId: (evidence as unknown as { circleId: string }).circleId, events: evidence.ledger.events as unknown as LedgerEvent[] }),
    [],
  );
  const [base, setBase] = useState<Source>(recorded);
  const [pick, setPick] = useState<"first" | "upgrades" | "lelang" | "live">("first");
  const [src, setSrc] = useState<Source>(recorded);
  const [tampered, setTampered] = useState(false);
  const [busy, setBusy] = useState(true);
  const [chain, setChain] = useState<{ ok: boolean; rows: ChainRow[]; firstBad?: number } | null>(null);
  const [draws, setDraws] = useState<{ commitment: string; seed?: string; seedOk: boolean | null; draws: DrawRow[] } | null>(null);
  const [att, setAtt] = useState<{ rows: AttestationRow[]; ok: boolean | null; supported: boolean } | null>(null);
  const [circleInput, setCircleInput] = useState("");
  // Every event is checked; only the first rows are drawn until asked, so the
  // page stays quick on a phone. A broken row always shows.
  const [showAll, setShowAll] = useState(false);
  const circleName = (src.events.find((e) => e.type === "circle_created")?.payload as { name?: string } | undefined)?.name ?? "Arisan";
  const [err, setErr] = useState("");

  const run = useCallback(async (s: Source) => {
    setBusy(true);
    try {
      const names = new Map<string, string>();
      for (const e of s.events) if (e.type === "member_joined") {
        const p = e.payload as { memberId: string; displayName: string };
        names.set(p.memberId, p.displayName);
      }
      const t0 = performance.now();
      const [c, d, a] = await Promise.all([checkChain(s.circleId, s.events), checkSeedAndDraws(s.events, names), checkAttestations(s.events)]);
      await new Promise((r) => setTimeout(r, Math.max(0, 450 - (performance.now() - t0))));
      setChain(c);
      setDraws(d);
      setAtt(a);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, []);

  // The first check waits until the page has painted and the browser is idle,
  // so hashing the record never competes with loading the page. Later checks
  // (tamper, reset, another circle) run at once.
  const [first, setFirst] = useState(true);
  useEffect(() => {
    if (!first) {
      run(src);
      return;
    }
    const go = () => { setFirst(false); run(src); };
    if (typeof window.requestIdleCallback === "function") {
      const id = window.requestIdleCallback(go, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(go, 300);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, run]);

  const tamper = () => {
    // Shave 1 CKB off one settled pot, the way a dishonest server would.
    const events = base.events.map((e) => ({ ...e, payload: { ...e.payload } }));
    const target = events.find((e) => e.type === "round_settled");
    if (target) target.payload.potBase = String(BigInt(String(target.payload.potBase ?? "0")) - 100000000n);
    setTampered(true);
    setSrc({ ...base, events });
  };
  const reset = () => {
    setTampered(false);
    setSrc(base);
  };
  const choose = async (p: "first" | "upgrades" | "lelang") => {
    setErr("");
    setTampered(false);
    setPick(p);
    let s = recorded;
    if (p !== "first") {
      // Loaded only when asked for, so the page stays light.
      const raw = p === "upgrades" ? (await import("@/data/evidence-upgrades-ckb.json")).default : (await import("@/data/evidence-lelang-ckb.json")).default;
      const m = raw as unknown as { circle: { id: string }; ledger: { events: LedgerEvent[] } };
      s = { circleId: m.circle.id, events: m.ledger.events };
    }
    setBase(s);
    setSrc(s);
  };
  const loadLive = async () => {
    setErr("");
    const id = circleInput.trim();
    if (!id) return;
    if (!API) return setErr("Server Aldgate belum terhubung ke situs ini. / The Aldgate server is not connected to this site yet.");
    try {
      const r = await fetch(`${API}/circles/${encodeURIComponent(id)}/ledger`);
      if (!r.ok) throw new Error(String(r.status));
      const j = (await r.json()) as { events: LedgerEvent[] };
      setTampered(false);
      setPick("live");
      setBase({ circleId: id, events: j.events });
      setSrc({ circleId: id, events: j.events });
    } catch (e) {
      setErr(`Gagal memuat / Could not load (${(e as Error).message})`);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Recorded circles">
        {([
          ["first", "Putaran pertama: batal, ulang, lunas", "First run: cancel, retry, settle"],
          ["upgrades", "Jaminan bergulir dan saksi hub", "Rolling guarantee and hub witness"],
          ["lelang", "Arisan lelang, tawaran tertutup", "Bidding arisan, sealed bids"],
        ] as const).map(([k, id, en]) => (
          <button key={k} role="tab" aria-selected={pick === k} disabled={busy} onClick={() => choose(k)}
            className={`rounded-full border px-4 py-2 text-sm transition-colors ${pick === k ? "border-ink bg-ink text-white" : "border-line bg-white hover:border-ink"}`}>
            <L id={id} en={en} />
          </button>
        ))}
      </div>
      <div className="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="eyebrow text-muted"><L id="Sedang diperiksa" en="Now checking" /></p>
          <p className="mt-1 truncate font-semibold">
            {circleName} · <span className="hash">{src.circleId}</span>{" "}
            {tampered && <span className="ml-1 rounded-full bg-[#f8dcdc] px-2 py-0.5 text-xs text-signal"><L id="sudah diubah" en="tampered" /></span>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {tampered ? (
            <button onClick={reset} disabled={busy} className="btn btn-primary h-10 text-sm"><L id="Kembalikan catatan asli" en="Restore the real record" /></button>
          ) : (
            <button onClick={tamper} disabled={busy} className="btn h-10 bg-signal text-sm text-white hover:opacity-90"><L id="Coba curangi: kurangi pot 1 CKB" en="Try to cheat: shave 1 CKB off a pot" /></button>
          )}
          <button onClick={() => run(src)} disabled={busy} className="btn btn-ghost h-10 text-sm"><L id="Periksa ulang" en="Check again" /></button>
        </div>
      </div>

      <div className={`grid gap-4 md:grid-cols-2 ${att && att.rows.length ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        <Verdict busy={busy} ok={chain?.ok}
          titleId="Rantai catatan" titleEn="Record chain"
          okId={`${chain?.rows.length ?? 0} kejadian, semua hash cocok`} okEn={`${chain?.rows.length ?? 0} events, every hash matches`}
          badId={`Putus di kejadian #${chain?.firstBad}`} badEn={`Broken at event #${chain?.firstBad}`} />
        <Verdict busy={busy} ok={draws?.seedOk ?? undefined}
          titleId="Benih undian" titleEn="Draw seed"
          okId="sha256(benih) sama dengan komitmen awal" okEn="sha256(seed) equals the opening commitment"
          badId="Benih tidak cocok dengan komitmen" badEn="Seed does not match the commitment" />
        <Verdict busy={busy} ok={draws ? draws.draws.length > 0 && draws.draws.every((d) => d.ok) : undefined}
          titleId="Kocok setiap putaran" titleEn="Every round's draw"
          okId={`${draws?.draws.length ?? 0} undian diulang, pemenang sama`} okEn={`${draws?.draws.length ?? 0} draws rerun, same winners`}
          badId="Ada undian yang tidak cocok" badEn="A draw does not match" />
        {att && att.rows.length > 0 && (
          <Verdict busy={busy} ok={att.ok ?? undefined}
            titleId="Saksi hub" titleEn="Hub witness"
            okId={`${att.rows.length} tanda tangan Ed25519 sah, setiap setoran ditahan hub`} okEn={`${att.rows.length} Ed25519 signatures valid, every share held at the hub`}
            badId={att.supported ? "Ada tanda tangan saksi yang tidak sah" : "Peramban ini belum bisa memeriksa Ed25519"} badEn={att.supported ? "A witness signature is not valid" : "This browser cannot check Ed25519 yet"} />
        )}
      </div>
      {tampered && chain && !chain.ok && !busy && (
        <p className="rounded-2xl bg-[#fdeeee] p-4 text-sm text-signal">
          <L
            id={`Satu angka diubah di kejadian #${chain.firstBad}. Hash-nya tidak lagi cocok, dan setiap kejadian sesudahnya menunjuk ke hash lama. Kecurangan tidak bisa disembunyikan.`}
            en={`One number was changed in event #${chain.firstBad}. Its hash no longer matches, and every later event points at the old hash. The cheat cannot be hidden.`}
          />
        </p>
      )}

      {draws && draws.draws.length > 0 && (
        <div className="card overflow-hidden">
          <div className="border-b border-line p-5">
            <p className="font-bold"><L id="Undian, diulang di perambanmu" en="Draws, rerun in your browser" /></p>
            <p className="hash mt-2 text-muted">commit {draws.commitment}</p>
            <p className="hash text-muted">seed&nbsp;&nbsp; {draws.seed}</p>
          </div>
          <div className="divide-y divide-line">
            {draws.draws.map((d) => (
              <div key={d.round} className="grid gap-2 p-5 md:grid-cols-[110px_1fr_auto] md:items-center">
                <p className="font-semibold"><L id={`Putaran ${d.round}`} en={`Round ${d.round}`} /></p>
                <div className="min-w-0 text-sm">
                  <p className="text-muted">
                    <L id="Yang berhak:" en="Eligible:" /> {d.eligible.join(", ")} · <L id="indeks" en="index" /> {d.index} → <b className="text-ink">{d.eligible[d.index ?? 0]}</b>
                  </p>
                  <p className="hash truncate text-muted">digest {d.digest}</p>
                </div>
                <span className={`text-sm font-semibold ${d.ok ? "text-jade" : "text-signal"}`}>{d.ok ? `✓ ${d.claimed}` : `✗ ${d.reason}`}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {chain && (
        <div className="overflow-hidden rounded-3xl border border-line bg-white">
          <div className="max-h-[460px] overflow-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="sticky top-0 bg-paper text-muted">
                <tr>
                  <th className="px-4 py-3 font-medium">#</th>
                  <th className="px-4 py-3 font-medium"><L id="Kejadian" en="Event" /></th>
                  <th className="px-4 py-3 font-medium"><L id="Hash dihitung ulang" en="Recomputed hash" /></th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {chain.rows.filter((r, i) => showAll || i < 20 || !r.ok).map((r) => (
                  <tr key={r.seq} className={r.ok ? "" : "bg-[#fdeeee]"}>
                    <td className="hash px-4 py-2 text-muted">{r.seq}</td>
                    <td className="px-4 py-2 font-medium">{r.type}</td>
                    <td className="hash px-4 py-2 text-muted">{r.computed.slice(0, 24)}…</td>
                    <td className={`px-4 py-2 text-right font-semibold ${r.ok ? "text-jade" : "text-signal"}`}>
                      {r.ok ? "✓" : r.linkOk ? <L id="✗ isi diubah" en="✗ content changed" /> : <L id="✗ rantai putus" en="✗ link broken" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!showAll && chain.rows.length > 20 && (
            <button onClick={() => setShowAll(true)} className="w-full border-t border-line px-4 py-3 text-sm font-semibold text-jade hover:bg-paper">
              <L id={`Tampilkan semua ${chain.rows.length} kejadian (semuanya sudah diperiksa)`} en={`Show all ${chain.rows.length} events (all of them are already checked)`} />
            </button>
          )}
        </div>
      )}

      <div className="card p-5">
        <p className="font-bold"><L id="Periksa arisan lain" en="Check another circle" /></p>
        <p className="mt-1 text-sm text-muted"><L id="Masukkan ID arisan. Catatannya diambil dari server lalu diperiksa di sini, bukan di server." en="Enter a circle ID. The record is fetched from the server and checked here, not on the server." /></p>
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input value={circleInput} onChange={(e) => setCircleInput(e.target.value)} placeholder="c_…" aria-label="Circle ID" className="hash h-11 flex-1 rounded-full border border-line bg-paper px-4 outline-none focus:border-jade" />
          <button onClick={loadLive} className="btn btn-primary h-11 text-sm"><L id="Muat dan periksa" en="Load and check" /></button>
        </div>
        {err && <p className="mt-3 text-sm text-signal">{err}</p>}
      </div>
    </div>
  );
}

function Verdict(p: { busy: boolean; ok?: boolean; titleId: string; titleEn: string; okId: string; okEn: string; badId: string; badEn: string }) {
  const state = p.busy || p.ok === undefined ? "busy" : p.ok ? "ok" : "bad";
  return (
    <div className={`rounded-3xl p-6 text-white transition-colors duration-500 ${state === "ok" ? "bg-jade" : state === "bad" ? "bg-signal" : "bg-ink"}`}>
      <p className="eyebrow opacity-70"><L id={p.titleId} en={p.titleEn} /></p>
      <p className="mt-4 text-4xl font-bold">{state === "busy" ? <span className="inline-block animate-pulse">…</span> : state === "ok" ? "✓" : "✗"}</p>
      <p className="mt-2 text-sm opacity-85">
        {state === "busy" ? <L id="Menghitung SHA-256…" en="Computing SHA-256…" /> : state === "ok" ? <L id={p.okId} en={p.okEn} /> : <L id={p.badId} en={p.badEn} />}
      </p>
    </div>
  );
}
