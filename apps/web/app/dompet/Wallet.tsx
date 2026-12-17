"use client";

// The member's Fiber wallet: a real Fiber node running in this browser tab
// (fiber-js WASM via @fiber-pay/sdk), shared with the circle screens through
// lib/browserNode. Keys are unlocked with a passkey, or a local password where
// the browser has no PRF. The member opens one channel to the Aldgate hub,
// pays shares from it, receives pots into it, and can close it at any time to
// get every coin back on chain to an address of their choosing.

import { useEffect, useState } from "react";
import Link from "next/link";
import { L, useLang } from "@/lib/lang";
import { CHAIN, aldgateNetwork, connectHub, ensureHub, isReady, sdkNow, sendAllOnChain, stopNode, useBrowserNode, currentNode, type NetworkInfo } from "@/lib/browserNode";
import { addressToScript } from "@/lib/ckbAddress";
import { API, numberLocale } from "@/lib/app";
import { useAgents } from "@/lib/memberAgent";
import { NodeGate } from "@/components/app/NodeGate";

type Chan = Awaited<ReturnType<NonNullable<ReturnType<typeof currentNode>>["listChannels"]>>["channels"][number];

const CKB_RPC = CHAIN === "mainnet" ? "https://mainnet.ckbapp.dev/" : "https://testnet.ckbapp.dev/";
// If the Aldgate server is unreachable, a public testnet node that takes browser peers.
const PUBLIC_PEER = "/dns4/thrall.fiber.channel/tcp/443/wss/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy";
// The hub accepts channels from 100 CKB. Mainnet stays small: this is the member's own money.
const CHANNEL_CKB = CHAIN === "mainnet" ? 150 : 500;
// A channel needs its funding plus on-chain fees and the cell the change sits in.
const HEADROOM_CKB = 100;

const ckb = (hex?: string | null) => (hex ? Number(BigInt(hex)) / 1e8 : 0);
const fmt = (n: number) => n.toLocaleString(numberLocale(), { maximumFractionDigits: 2 });
const stateLabel = (s: string, lang: string) => {
  const u = s.toUpperCase();
  if (u.includes("READY")) return lang === "en" ? "ready" : "siap";
  if (u.includes("CLOS") || u.includes("SHUTDOWN")) return lang === "en" ? "closing" : "ditutup";
  return lang === "en" ? "opening" : "sedang dibuka";
};

async function onChainCkb(lock: { code_hash: string; hash_type: string; args: string }) {
  const r = await fetch(CKB_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id: 1, jsonrpc: "2.0", method: "get_cells_capacity", params: [{ script: lock, script_type: "lock" }] }),
  });
  const j = await r.json();
  return ckb(j.result?.capacity);
}

export function Wallet() {
  const { lang } = useLang();
  const { phase, info } = useBrowserNode();
  const { log } = useAgents();
  const [net, setNet] = useState<NetworkInfo | null>(null);
  const [err, setErr] = useState("");
  const [address, setAddress] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [peers, setPeers] = useState(0);
  const [channels, setChannels] = useState<Chan[]>([]);
  const [invoice, setInvoice] = useState("");
  const [payMsg, setPayMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState("");
  const [withdrawTo, setWithdrawTo] = useState("");
  const [withdrawMsg, setWithdrawMsg] = useState("");

  useEffect(() => { aldgateNetwork().then(setNet); }, []);

  const refresh = async () => {
    const n = currentNode();
    const m = sdkNow();
    if (!n || !m) return;
    await ensureHub(n).catch(() => undefined);
    const [i, p, c] = await Promise.all([n.nodeInfo(), n.listPeers(), n.listChannels({})]);
    setPeers(p.peers.length);
    setChannels(c.channels);
    setAddress(m.scriptToAddress(i.default_funding_lock_script, CHAIN));
    onChainCkb(i.default_funding_lock_script).then(setBalance).catch(() => setBalance(null));
  };

  useEffect(() => {
    if (phase !== "running") return;
    refresh().catch(() => undefined);
    const t = setInterval(() => refresh().catch(() => undefined), 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const copy = (what: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(""), 1500);
  };

  const openChannel = async () => {
    const n = currentNode()!;
    setBusy("channel");
    setErr("");
    try {
      const hub = await connectHub(n, CHAIN === "testnet" ? PUBLIC_PEER : undefined);
      // The hub funds its side from its own cells, so opens take turns: wait for ours.
      if (API) {
        const me = (await n.nodeInfo()).pubkey;
        const deadline = Date.now() + 6 * 60_000;
        for (;;) {
          const r = await fetch(`${API}/hub/open-slot`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pubkey: me }) })
            .then((x) => (x.ok ? x.json() : { granted: true })).catch(() => ({ granted: true }));
          if (r.granted || Date.now() > deadline) break;
          setErr(lang === "en" ? "The hub is opening a channel for another member first. You are next, usually within 2 minutes. Keep this page open." : "Hub sedang membuka channel untuk anggota lain dulu. Kamu berikutnya, biasanya dalam 2 menit. Biarkan halaman ini terbuka.");
          await new Promise((res) => setTimeout(res, 5000));
        }
        setErr("");
      }
      await n.openChannel({ pubkey: hub, funding_amount: sdkNow()!.ckbToShannons(CHANNEL_CKB), public: true });
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const pay = async () => {
    const n = currentNode()!;
    setBusy("pay");
    setPayMsg("");
    try {
      const r = await n.sendPayment({ invoice: invoice.trim() });
      setPayMsg(`${r.status} · ${r.payment_hash.slice(0, 18)}…`);
      await refresh();
    } catch (e) {
      setPayMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  // Testnet only: the hub opens a channel to this node and sends it test CKB
  // over Fiber. No faucet captcha: the server first sends the reserve on chain.
  const [topupMsg, setTopupMsg] = useState("");
  const topup = async () => {
    const n = currentNode()!;
    const info = await n.nodeInfo();
    setBusy("topup");
    setTopupMsg(lang === "en" ? "Connecting to the Aldgate hub…" : "Menghubungkan ke hub Aldgate…");
    try {
      await connectHub(n);
      const post = async (path: string, body: unknown) => {
        const r = await fetch(`${API}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json();
        if (!r.ok) throw Object.assign(new Error(j.message ?? `HTTP ${r.status}`), { code: j.error as string | undefined });
        return j;
      };
      const ask = { pubkey: info.pubkey, lock: info.default_funding_lock_script };
      let s = await post("/testnet/topup", ask);
      const deadline = Date.now() + 8 * 60_000;
      while (s.status !== "ready" && Date.now() < deadline) {
        setTopupMsg(s.status === "funding"
          ? (lang === "en" ? "Step 1 of 2: sending your wallet 200 test CKB on chain for its channel reserve (about 30 seconds)…" : "Langkah 1 dari 2: mengirim 200 CKB uji ke dompetmu di chain untuk cadangan channel (sekitar 30 detik)…")
          : s.status === "queued"
          ? (lang === "en" ? "Step 2 of 2: the hub is opening a channel for another member first. You are next in line, usually within 2 minutes…" : "Langkah 2 dari 2: hub sedang membuka channel untuk anggota lain dulu. Kamu berikutnya, biasanya dalam 2 menit…")
          : (lang === "en" ? "Step 2 of 2: the hub is opening a channel to you (about 1 to 2 minutes on testnet)…" : "Langkah 2 dari 2: hub sedang membuka channel ke kamu (sekitar 1 sampai 2 menit di testnet)…"));
        await new Promise((r) => setTimeout(r, 5000));
        // A dropped request or a phone waking up must not end the wait.
        await ensureHub(n).catch(() => undefined);
        try {
          s = await post("/testnet/topup", ask);
        } catch (e) {
          // A dropped or rate-limited request must not end the wait, but a refusal
          // (daily cap, already given, empty faucet) is final: show it now instead of after 8 minutes.
          const code = (e as { code?: string }).code;
          if (code === "cap" || code === "already" || code === "faucet" || code === "hub_empty") throw e;
        }
      }
      if (s.status !== "ready") throw new Error(lang === "en" ? "The channel is still opening. Try again in a minute." : "Channel masih dibuka. Coba lagi semenit lagi.");
      await refresh();
      if (s.alreadyGiven) {
        setTopupMsg(lang === "en" ? "Your channel with the hub is ready." : "Channel-mu dengan hub sudah siap.");
        return;
      }
      const preimage = "0x" + [...crypto.getRandomValues(new Uint8Array(32))].map((b) => b.toString(16).padStart(2, "0")).join("");
      const inv = await n.newInvoice({
        amount: `0x${BigInt(s.giftBase).toString(16)}`,
        currency: CHAIN === "mainnet" ? "Fibb" : "Fibt",
        description: "Aldgate test top-up",
        payment_preimage: preimage,
        expiry: "0xe10",
      } as Parameters<typeof n.newInvoice>[0]);
      await post("/testnet/topup/pay", { pubkey: info.pubkey, invoice: inv.invoice_address });
      setTopupMsg(lang === "en" ? "Done: the hub sent you test CKB over Fiber." : "Selesai: hub mengirim CKB uji lewat Fiber.");
      setTimeout(() => refresh().catch(() => undefined), 2500);
    } catch (e) {
      setTopupMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  // Close every channel cooperatively and send the coins on chain to the
  // address the member typed. A channel is a deposit: closing returns it all
  // except a small on-chain fee.
  const withdraw = async () => {
    const n = currentNode()!;
    setWithdrawMsg("");
    let script;
    try {
      script = addressToScript(withdrawTo, CHAIN);
    } catch (e) {
      setWithdrawMsg((e as Error).message);
      return;
    }
    setBusy("withdraw");
    try {
      const open = channels.filter(isReady);
      if (open.length === 0) throw new Error(lang === "en" ? "No open channel to close." : "Tidak ada channel terbuka.");
      for (const c of open) {
        await n.shutdownChannel({ channel_id: c.channel_id, close_script: script, fee_rate: "0x3FC" } as Parameters<typeof n.shutdownChannel>[0]);
      }
      setWithdrawMsg(lang === "en"
        ? `Closing ${open.length} channel(s). The coins reach your address after the closing transaction confirms, usually within a few minutes.`
        : `Menutup ${open.length} channel. Koin sampai di alamatmu setelah transaksi penutupan terkonfirmasi, biasanya beberapa menit.`);
      await refresh();
    } catch (e) {
      setWithdrawMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  // What is left at the top-up address (the channel reserve change, a top-up
  // never put in a channel) goes out with an ordinary transfer.
  const sendOnChain = async () => {
    setWithdrawMsg("");
    try {
      addressToScript(withdrawTo, CHAIN);
    } catch (e) {
      setWithdrawMsg((e as Error).message);
      return;
    }
    setBusy("onchain");
    try {
      const r = await sendAllOnChain(withdrawTo);
      setWithdrawMsg(lang === "en"
        ? `Sent ${r.ckb.toFixed(2)} CKB on chain. Transaction ${r.txHash.slice(0, 18)}…`
        : `Terkirim ${r.ckb.toFixed(2)} CKB on-chain. Transaksi ${r.txHash.slice(0, 18)}…`);
      await refresh();
    } catch (e) {
      setWithdrawMsg((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const ready = channels.filter(isReady);
  const spendable = ready.reduce((s, c) => s + ckb(c.local_balance) - ckb(c.offered_tlc_balance), 0);
  const canOpen = (balance ?? 0) >= CHANNEL_CKB + HEADROOM_CKB;
  // A channel already on its way: pressing again would lock a second deposit.
  const opening = channels.some((c) => { const u = String(c.state?.state_name ?? "").toUpperCase(); return !u.includes("READY") && !u.includes("CLOS") && !u.includes("SHUTDOWN"); });
  const netLabel = CHAIN === "mainnet" ? "mainnet" : "testnet";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className={`rounded-full px-3 py-1 font-semibold text-white ${CHAIN === "mainnet" ? "bg-brass" : "bg-ink"}`}>
          {CHAIN === "mainnet" ? "CKB mainnet" : "CKB testnet"}
        </span>
        {net?.hubWss && <span className="text-muted"><L id="Terhubung ke hub Aldgate lewat wss" en="Connects to the Aldgate hub over wss" /></span>}
      </div>

      {phase !== "running" && <NodeGate />}

      {phase === "running" && info && (
        <>
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-jade" />
                <p className="font-bold"><L id="Node Fiber-mu menyala di tab ini" en="Your Fiber node is running in this tab" /></p>
              </div>
              <button onClick={stopNode} className="text-sm font-semibold text-muted hover:text-ink"><L id="Matikan" en="Stop" /></button>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-3">
              <Stat label={<L id={`Peer ${netLabel}`} en={`${netLabel[0]!.toUpperCase()}${netLabel.slice(1)} peers`} />} value={String(peers)} />
              <Stat label={<L id="Saldo di chain" en="On-chain balance" />} value={balance === null ? "…" : `${fmt(balance)} CKB`} />
              <Stat label={<L id="Bisa dibayar lewat Fiber" en="Spendable over Fiber" />} value={`${fmt(spendable)} CKB`} />
            </div>
            <div className="space-y-3 border-t border-line p-5 text-sm">
              <div>
                <p className="mb-1 text-muted"><L id="Kunci publik node (dipakai saat gabung arisan)" en="Node public key (used when you join a circle)" /></p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hash break-all">{info.pubkey}</span>
                  <button onClick={() => copy("pk", info.pubkey)} className="text-xs font-semibold text-jade">
                    {copied === "pk" ? <L id="Tersalin" en="Copied" /> : <L id="Salin" en="Copy" />}
                  </button>
                </div>
              </div>
              <div>
                <p className="mb-1 text-muted"><L id={`Alamat isi saldo (CKB ${netLabel})`} en={`Top-up address (CKB ${netLabel})`} /></p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hash break-all">{address}</span>
                  {address && <button onClick={() => copy("addr", address)} className="text-xs font-semibold text-jade">{copied === "addr" ? <L id="Tersalin" en="Copied" /> : <L id="Salin" en="Copy" />}</button>}
                </div>
                <p className="mt-1 text-xs text-muted">
                  {CHAIN === "mainnet"
                    ? <L id="Kirim CKB dari bursa atau dompetmu ke alamat ini. Ini uangmu sendiri; kuncinya hanya ada di perangkat ini."
                      en="Send CKB from an exchange or your wallet to this address. It is your own money; the key exists only on this device." />
                    : <>{ready.length === 0
                      ? (lang === "en" ? "The button below fills it for you. You can also use the " : "Tombol di bawah mengisinya untukmu. Bisa juga lewat ")
                      : (lang === "en" ? "To add more, use the " : "Untuk menambah saldo, pakai ")}
                      <a href="https://faucet.nervos.org/" target="_blank" rel="noreferrer" className="font-semibold text-jade underline">{lang === "en" ? "Nervos testnet faucet" : "faucet testnet Nervos"}</a>.</>}
                </p>
              </div>
            </div>
          </div>

          <div className="card p-5">
            <p className="eyebrow text-jade"><L id="Langkah 2" en="Step 2" />{ready.length > 0 && <span className="ml-2 rounded-full bg-jade px-2 py-0.5 text-[10px] text-white"><L id="selesai" en="done" /></span>}</p>
            <h3 className="mt-1 text-lg font-bold">{ready.length > 0
              ? <L id="Jalur pembayaran ke hub Aldgate sudah siap" en="Your payment channel to the Aldgate hub is ready" />
              : <L id="Buka jalur pembayaran ke hub Aldgate" en="Open a payment channel to the Aldgate hub" />}</h3>
            {ready.length === 0 && <p className="mt-1 text-sm text-muted">
              <L id={`Kunci ${CHANNEL_CKB} CKB di channel. Ini titipan, bukan biaya: tutup kapan saja dan semuanya kembali kecuali ongkos transaksi kecil.`}
                en={`Lock ${CHANNEL_CKB} CKB in a channel. It is a deposit, not a fee: close it any time and it all comes back except a small transaction fee.`} />
            </p>}
            {channels.length > 0 && (
              <ul className="mt-4 space-y-2 text-sm">
                {channels.map((c) => (
                  <li key={c.channel_id} className="flex flex-wrap justify-between gap-2 rounded-2xl bg-mist/60 px-4 py-3">
                    <span className="hash">{c.channel_id.slice(0, 14)}…</span>
                    <span>{stateLabel(String(c.state.state_name), lang)}</span>
                    <span className="font-semibold">{fmt(ckb(c.local_balance))} CKB</span>
                  </li>
                ))}
              </ul>
            )}
            {CHAIN === "testnet" && API && (ready.length === 0 || spendable < 1 || topupMsg) && (
              <div className="mt-4 rounded-2xl bg-mist/60 p-4 text-sm">
                <p className="font-semibold"><L id="Cara tercepat di testnet" en="Fastest way on testnet" /></p>
                <p className="mt-1 text-muted"><L id="Aldgate mengirim cadangan channel ke dompetmu, lalu hub membuka channel dan mengirim 200 CKB uji lewat Fiber. Tanpa captcha, sekitar 2 menit." en="Aldgate sends your wallet its channel reserve, then the hub opens a channel and sends 200 test CKB over Fiber. No captcha, about 2 minutes." /></p>
                <button onClick={topup} disabled={busy === "topup"} className="btn btn-primary mt-3 h-10 text-sm disabled:opacity-50">
                  {busy === "topup" ? <L id="Sedang diisi…" en="Topping up…" /> : <L id="Isi 200 CKB uji" en="Get 200 test CKB" />}
                </button>
                {topupMsg && <p className="mt-2">{topupMsg}</p>}
              </div>
            )}
            {ready.length === 0 && opening && (
              <p className="mt-4 text-sm text-muted"><L id="Channel sedang dibuka di chain, biasanya 1 sampai 3 menit. Tidak perlu menekan lagi." en="Your channel is opening on chain, usually 1 to 3 minutes. No need to press again." /></p>
            )}
            {ready.length === 0 && !opening && <>
            <button onClick={openChannel} disabled={busy === "channel" || !canOpen} className="btn btn-primary mt-4 disabled:opacity-40">
              {busy === "channel" ? <L id="Membuka…" en="Opening…" /> : <L id={`Buka channel ${CHANNEL_CKB} CKB`} en={`Open a ${CHANNEL_CKB} CKB channel`} />}
            </button>
            {!canOpen && <p className="mt-2 text-xs text-muted"><L id={`Butuh minimal ${CHANNEL_CKB + HEADROOM_CKB} CKB di alamat isi saldo.`} en={`Needs at least ${CHANNEL_CKB + HEADROOM_CKB} CKB at the top-up address.`} /></p>}
            </>}
            {err && <p className="mt-2 text-sm text-signal">{err}</p>}
          </div>

          <div className="card p-5">
            <p className="eyebrow text-jade"><L id="Langkah 3" en="Step 3" /></p>
            <h3 className="mt-1 text-lg font-bold"><L id="Ikut arisan" en="Join a circle" /></h3>
            <p className="mt-1 text-sm text-muted">
              <L id="Buat atau gabung arisan. Kolom node terisi sendiri, dan di layar arisan kamu membayar dengan satu ketukan. Saat giliranmu, pot masuk ke dompet ini begitu kamu membuka Aldgate."
                en="Start or join a circle. The node field fills itself in, and on the circle screen you pay with one tap. When it is your turn, the pot lands in this wallet as soon as you open Aldgate." />
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/buat" className="btn btn-primary h-10 text-sm"><L id="Buat arisan" en="Start a circle" /></Link>
              <Link href="/saya" className="btn btn-ghost h-10 text-sm"><L id="Arisanku" en="My circles" /></Link>
            </div>
            <details className="mt-4 text-sm">
              <summary className="cursor-pointer font-semibold text-muted"><L id="Bayar invoice Fiber lain" en="Pay another Fiber invoice" /></summary>
              <textarea value={invoice} onChange={(e) => setInvoice(e.target.value)} rows={3} spellCheck={false} placeholder={CHAIN === "mainnet" ? "fibb…" : "fibt…"}
                className="hash mt-3 w-full rounded-2xl border border-line bg-paper p-4 outline-none focus:border-jade" />
              <button onClick={pay} disabled={!invoice.trim() || busy === "pay" || ready.length === 0} className="btn btn-primary mt-3 h-10 text-sm disabled:opacity-40">
                {busy === "pay" ? <L id="Membayar…" en="Paying…" /> : <L id="Bayar dari dompet ini" en="Pay from this wallet" />}
              </button>
              {payMsg && <p className="hash mt-3">{payMsg}</p>}
            </details>
          </div>

          <div className="card p-5">
            <p className="eyebrow text-muted"><L id="Tarik dana" en="Withdraw" /></p>
            <h3 className="mt-1 text-lg font-bold"><L id="Tutup channel dan kirim ke alamatmu" en="Close the channel and send to your address" /></h3>
            <p className="mt-1 text-sm text-muted">
              <L id="Semua saldo channel dikirim ke alamat CKB yang kamu tulis, misalnya alamat setoran bursa atau dompet JoyID."
                en="The whole channel balance goes to the CKB address you type, for example an exchange deposit address or a JoyID wallet." />
            </p>
            <input value={withdrawTo} onChange={(e) => setWithdrawTo(e.target.value)} spellCheck={false}
              placeholder={CHAIN === "mainnet" ? "ckb1q…" : "ckt1q…"}
              className="hash mt-3 h-11 w-full rounded-2xl border border-line bg-paper px-4 text-sm outline-none focus:border-jade" />
            <button onClick={withdraw} disabled={!withdrawTo.trim() || busy === "withdraw" || ready.length === 0} className="btn mt-3 h-10 bg-ink text-sm text-white disabled:opacity-40">
              {busy === "withdraw" ? <L id="Menutup…" en="Closing…" /> : <L id="Tutup dan tarik" en="Close and withdraw" />}
            </button>
            <button onClick={sendOnChain} disabled={!withdrawTo.trim() || busy === "onchain" || !(balance && balance > 0)} className="btn ml-2 mt-3 h-10 border border-line text-sm disabled:opacity-40">
              {busy === "onchain"
                ? <L id="Mengirim…" en="Sending…" />
                : <L id={`Kirim saldo on-chain (${(balance ?? 0).toFixed(2)} CKB)`} en={`Send on-chain balance (${(balance ?? 0).toFixed(2)} CKB)`} />}
            </button>
            <p className="mt-2 text-xs text-muted">
              <L id="Menutup channel mengembalikan isi channel. CKB yang tidak pernah masuk channel tetap di alamat isi saldo; tombol kedua mengirim semuanya ke alamat yang sama."
                en="Closing a channel returns what was in it. CKB that never went into a channel stays at the top-up address; the second button sends all of it to the same address." />
            </p>
            {withdrawMsg && <p className="mt-2 text-sm">{withdrawMsg}</p>}
          </div>

          {log.length > 0 && (
            <div className="card p-5">
              <p className="eyebrow text-muted"><L id="Yang dikerjakan agenmu" en="What your agent did" /></p>
              <ol className="mt-2 space-y-1 text-xs">
                {log.slice(0, 12).map((l, i) => (
                  <li key={i} className="flex gap-2"><span className="hash text-muted">{l.at.slice(11, 19)}</span><span className="font-medium">{l.circle}</span><span>{l.msg}</span></li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: React.ReactNode; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-xl font-bold">{value}</p>
    </div>
  );
}
