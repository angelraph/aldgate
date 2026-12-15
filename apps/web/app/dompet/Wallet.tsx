"use client";

// A real Fiber testnet node running in this browser tab (fiber-js WASM via
// @fiber-pay/sdk). Keys are unlocked with a passkey (WebAuthn PRF) so there is
// no seed phrase; browsers without PRF fall back to a local password. Nothing
// here leaves the browser except normal Fiber peer traffic.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { L, useLang } from "@/lib/lang";
import { saveNodeKey } from "@/lib/app";

type Sdk = typeof import("@fiber-pay/sdk/browser");
type Node = InstanceType<Sdk["FiberBrowserNode"]>;
type Info = Awaited<ReturnType<Node["nodeInfo"]>>;
type Chan = Awaited<ReturnType<Node["listChannels"]>>["channels"][number];

const WALLET_ID = "aldgate-wallet";
const CKB_RPC = "https://testnet.ckbapp.dev/";
// A public testnet node that accepts browser (WSS) peers.
const PUBLIC_PEER = "/dns4/thrall.fiber.channel/tcp/443/wss/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy";
const CHANNEL_CKB = 500;

type Phase = "checking" | "idle" | "starting" | "running" | "error";

const ckb = (hex?: string | null) => (hex ? Number(BigInt(hex)) / 1e8 : 0);
const fmt = (n: number) => n.toLocaleString("id-ID", { maximumFractionDigits: 2 });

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
  const sdk = useRef<Sdk | null>(null);
  const node = useRef<Node | null>(null);
  const [phase, setPhase] = useState<Phase>("checking");
  const [passkey, setPasskey] = useState<{ supported: boolean; reason: string; configured: boolean }>({ supported: false, reason: "", configured: false });
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [err, setErr] = useState("");
  const [info, setInfo] = useState<Info | null>(null);
  const [address, setAddress] = useState("");
  const [balance, setBalance] = useState<number | null>(null);
  const [peers, setPeers] = useState(0);
  const [channels, setChannels] = useState<Chan[]>([]);
  const [invoice, setInvoice] = useState("");
  const [payMsg, setPayMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (typeof window === "undefined" || !window.crossOriginIsolated) {
        setErr(lang === "en" ? "This page needs cross-origin isolation to run the node. Reload it once." : "Halaman ini perlu isolasi lintas origin untuk menjalankan node. Muat ulang sekali.");
        setPhase("error");
        return;
      }
      const m = await import("@fiber-pay/sdk/browser");
      if (!alive) return;
      sdk.current = m;
      const status = await m.PasskeyCredentialProvider.getSupportStatus();
      const configured = new m.PasskeyCredentialProvider(WALLET_ID).isConfigured();
      setPasskey({ supported: status.supported, reason: String(status.reason), configured });
      if (!status.supported) setUsePassword(true);
      setPhase("idle");
    })().catch((e) => { setErr((e as Error).message); setPhase("error"); });
    return () => {
      alive = false;
      node.current?.stop().catch(() => undefined);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = async () => {
    const n = node.current;
    if (!n) return;
    const [i, p, c] = await Promise.all([n.nodeInfo(), n.listPeers(), n.listChannels({})]);
    setInfo(i);
    setPeers(p.peers.length);
    setChannels(c.channels);
    const addr = sdk.current!.scriptToAddress(i.default_funding_lock_script, "testnet");
    setAddress(addr);
    onChainCkb(i.default_funding_lock_script).then(setBalance).catch(() => setBalance(null));
  };

  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => refresh().catch(() => undefined), 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const start = async () => {
    const m = sdk.current!;
    setErr("");
    setPhase("starting");
    try {
      let credential;
      if (usePassword) {
        if (password.length < 8) throw new Error(lang === "en" ? "Use at least 8 characters." : "Pakai minimal 8 karakter.");
        credential = new m.PasswordCredentialProvider(WALLET_ID);
      } else {
        const pk = new m.PasskeyCredentialProvider(WALLET_ID);
        if (!pk.isConfigured()) await pk.register("Aldgate");
        credential = pk;
      }
      const n = new m.FiberBrowserNode({ network: "testnet", credential, nodeConfig: { logLevel: "error" } });
      const i = await n.start(usePassword ? { password } : {});
      node.current = n;
      saveNodeKey(i.pubkey);
      setPasskey((p) => ({ ...p, configured: !usePassword || p.configured }));
      setPhase("running");
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
      setPhase("idle");
    }
  };

  const openChannel = async () => {
    const n = node.current!;
    setBusy("channel");
    setErr("");
    try {
      await n.connectPeer({ address: PUBLIC_PEER });
      const deadline = Date.now() + 20000;
      const peerId = PUBLIC_PEER.split("/p2p/")[1]!;
      let peer: `0x${string}` | undefined;
      while (!peer && Date.now() < deadline) {
        const list = (await n.listPeers()).peers;
        peer = (list.find((p) => String(p.address).includes(peerId)) ?? list[0])?.pubkey as `0x${string}` | undefined;
        if (!peer) await new Promise((r) => setTimeout(r, 1500));
      }
      if (!peer) throw new Error(lang === "en" ? "Could not reach a public testnet node." : "Tidak bisa terhubung ke node testnet publik.");
      await n.openChannel({ pubkey: peer, funding_amount: sdk.current!.ckbToShannons(CHANNEL_CKB), public: true });
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  };

  const pay = async () => {
    const n = node.current!;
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

  const stop = async () => {
    await node.current?.stop().catch(() => undefined);
    node.current = null;
    setInfo(null);
    setPhase("idle");
  };

  const ready = channels.filter((c) => ["ChannelReady", "CHANNEL_READY"].includes(String(c.state.state_name)));
  const spendable = ready.reduce((s, c) => s + ckb(c.local_balance) - ckb(c.offered_tlc_balance), 0);

  return (
    <div className="space-y-6">
      {phase === "checking" && <p className="text-muted"><L id="Memeriksa browser-mu…" en="Checking your browser…" /></p>}

      {(phase === "idle" || phase === "starting") && (
        <div className="card p-6 sm:p-8">
          <p className="eyebrow text-jade"><L id="Langkah 1" en="Step 1" /></p>
          <h2 className="mt-2 text-2xl font-bold">
            {passkey.configured && !usePassword
              ? <L id="Buka dompetmu" en="Open your wallet" />
              : <L id="Buat dompet Fiber di browser ini" en="Create a Fiber wallet in this browser" />}
          </h2>
          <p className="mt-2 max-w-prose text-muted">
            {usePassword
              ? <L id="Browser ini belum bisa memakai passkey untuk kunci node, jadi kuncinya dilindungi kata sandi yang hanya tersimpan di sini. Kata sandi tidak pernah dikirim ke mana pun." en="This browser can't use a passkey for node keys yet, so the keys are protected by a password that stays here. The password is never sent anywhere." />
              : <L id="Sidik jari atau PIN perangkatmu membuka kunci node. Tidak ada frasa rahasia untuk dicatat, dan Aldgate tidak pernah melihat kuncimu." en="Your fingerprint or device PIN unlocks the node keys. No seed phrase to write down, and Aldgate never sees your keys." />}
          </p>
          {usePassword && (
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password"
              placeholder={lang === "en" ? "Local password (8+ characters)" : "Kata sandi lokal (8+ karakter)"}
              className="mt-5 h-12 w-full max-w-sm rounded-2xl border border-line bg-paper px-4 outline-none focus:border-jade" />
          )}
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button onClick={start} disabled={phase === "starting"} className="btn btn-primary disabled:opacity-50">
              {phase === "starting"
                ? <L id="Menyalakan node…" en="Starting the node…" />
                : usePassword ? <L id="Nyalakan node" en="Start the node" /> : <L id="Lanjut dengan passkey" en="Continue with passkey" />}
            </button>
            {passkey.supported && (
              <button onClick={() => setUsePassword((v) => !v)} className="text-sm font-semibold text-jade underline">
                {usePassword ? <L id="Pakai passkey saja" en="Use a passkey instead" /> : <L id="Pakai kata sandi" en="Use a password" />}
              </button>
            )}
          </div>
          {phase === "starting" && <p className="mt-4 text-sm text-muted"><L id="Node pertama kali butuh 10 sampai 30 detik untuk memuat dan terhubung ke testnet." en="The first start takes 10 to 30 seconds to load and reach testnet." /></p>}
        </div>
      )}

      {phase === "running" && info && (
        <>
          <div className="card overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line p-5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 animate-pulse-dot rounded-full bg-jade" />
                <p className="font-bold"><L id="Node Fiber-mu menyala di tab ini" en="Your Fiber node is running in this tab" /></p>
              </div>
              <button onClick={stop} className="text-sm font-semibold text-muted hover:text-ink"><L id="Matikan" en="Stop" /></button>
            </div>
            <div className="grid gap-5 p-5 sm:grid-cols-3">
              <Stat label={<L id="Peer testnet" en="Testnet peers" />} value={String(peers)} />
              <Stat label={<L id="Saldo di chain" en="On-chain balance" />} value={balance === null ? "…" : `${fmt(balance)} CKB`} />
              <Stat label={<L id="Bisa dibayar lewat Fiber" en="Spendable over Fiber" />} value={`${fmt(spendable)} CKB`} />
            </div>
            <div className="space-y-3 border-t border-line p-5 text-sm">
              <div>
                <p className="mb-1 text-muted"><L id="Kunci publik node (dipakai saat gabung arisan)" en="Node public key (used when you join a circle)" /></p>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="hash break-all">{info.pubkey}</span>
                  <button onClick={() => { navigator.clipboard.writeText(info.pubkey); setCopied(true); setTimeout(() => setCopied(false), 1500); }} className="text-xs font-semibold text-jade">
                    {copied ? <L id="Tersalin" en="Copied" /> : <L id="Salin" en="Copy" />}
                  </button>
                </div>
              </div>
              <div>
                <p className="mb-1 text-muted"><L id="Alamat isi saldo (CKB testnet)" en="Top-up address (CKB testnet)" /></p>
                <span className="hash break-all">{address}</span>
                <p className="mt-1 text-xs text-muted">
                  <L id="Isi gratis dari" en="Fill it for free from the" />{" "}
                  <a href="https://faucet.nervos.org/" target="_blank" rel="noreferrer" className="font-semibold text-jade underline"><L id="faucet testnet Nervos" en="Nervos testnet faucet" /></a>.
                </p>
              </div>
            </div>
          </div>

          <div className="card p-5">
            <p className="eyebrow text-jade"><L id="Langkah 2" en="Step 2" /></p>
            <h3 className="mt-1 text-lg font-bold"><L id="Buka jalur pembayaran" en="Open a payment channel" /></h3>
            <p className="mt-1 text-sm text-muted">
              <L id={`Kunci ${CHANNEL_CKB} CKB di channel ke node testnet publik. Setelah siap (sekitar 1 sampai 2 menit), kamu bisa membayar setoran arisan dari tab ini.`}
                en={`Lock ${CHANNEL_CKB} CKB in a channel to a public testnet node. Once it is ready (about 1 to 2 minutes) you can pay circle shares from this tab.`} />
            </p>
            {channels.length > 0 && (
              <ul className="mt-4 space-y-2 text-sm">
                {channels.map((c) => (
                  <li key={c.channel_id} className="flex flex-wrap justify-between gap-2 rounded-2xl bg-mist/60 px-4 py-3">
                    <span className="hash">{c.channel_id.slice(0, 14)}…</span>
                    <span>{c.state.state_name}</span>
                    <span className="font-semibold">{fmt(ckb(c.local_balance))} CKB</span>
                  </li>
                ))}
              </ul>
            )}
            <button onClick={openChannel} disabled={busy === "channel" || (balance ?? 0) < CHANNEL_CKB + 100} className="btn btn-primary mt-4 disabled:opacity-40">
              {busy === "channel" ? <L id="Membuka…" en="Opening…" /> : <L id={`Buka channel ${CHANNEL_CKB} CKB`} en={`Open a ${CHANNEL_CKB} CKB channel`} />}
            </button>
            {(balance ?? 0) < CHANNEL_CKB + 100 && <p className="mt-2 text-xs text-muted"><L id={`Butuh minimal ${CHANNEL_CKB + 100} CKB di alamat isi saldo.`} en={`Needs at least ${CHANNEL_CKB + 100} CKB at the top-up address.`} /></p>}
          </div>

          <div className="card p-5">
            <p className="eyebrow text-jade"><L id="Langkah 3" en="Step 3" /></p>
            <h3 className="mt-1 text-lg font-bold"><L id="Bayar setoran" en="Pay a share" /></h3>
            <p className="mt-1 text-sm text-muted"><L id="Tempel invoice setoran dari layar arisanmu. Uangnya terkunci untuk penerima giliran sampai semua anggota membayar." en="Paste the share invoice from your circle screen. The money is locked for this round's recipient until everyone has paid." /></p>
            <textarea value={invoice} onChange={(e) => setInvoice(e.target.value)} rows={3} spellCheck={false} placeholder="fibt…"
              className="hash mt-4 w-full rounded-2xl border border-line bg-paper p-4 outline-none focus:border-jade" />
            <button onClick={pay} disabled={!invoice.trim() || busy === "pay" || ready.length === 0} className="btn btn-primary mt-3 disabled:opacity-40">
              {busy === "pay" ? <L id="Membayar…" en="Paying…" /> : <L id="Bayar dari dompet ini" en="Pay from this wallet" />}
            </button>
            {payMsg && <p className="hash mt-3 text-sm">{payMsg}</p>}
          </div>

          <p className="text-sm text-muted">
            <L id="Kunci publikmu sudah diingat. Saat" en="Your public key is remembered. When you" />{" "}
            <Link href="/buat" className="font-semibold text-jade underline"><L id="membuat" en="start" /></Link>{" "}
            <L id="atau bergabung ke arisan, kolom node terisi sendiri." en="or join a circle, the node field fills itself in." />
          </p>
        </>
      )}

      {err && <p className="rounded-2xl bg-[#fdeeee] p-4 text-sm text-signal">{err}</p>}
      {passkey.reason && !passkey.supported && phase !== "checking" && (
        <p className="text-xs text-muted"><L id="Status passkey" en="Passkey status" />: {passkey.reason}</p>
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
