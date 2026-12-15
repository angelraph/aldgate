"use client";

import { useEffect, useState } from "react";
import { L, useT } from "@/lib/lang";

import { TESTNET_API as API } from "@/lib/chain";
const QUEUE = "aldgate-survey-queue";

type Answers = {
  role: "member" | "treasurer" | "never" | "other" | "";
  groups: "0" | "1" | "2-3" | "4+" | "";
  share: "<100k" | "100-500k" | "500k-1m" | ">1m" | "";
  problems: string[];
  wouldUse: number;
  worry: string;
  region: string;
};

const EMPTY: Answers = { role: "", groups: "", share: "", problems: [], wouldUse: 0, worry: "", region: "" };

async function send(a: Omit<Answers, "">) {
  const r = await fetch(`${API}/survey`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...a, worry: a.worry || undefined, region: a.region || undefined }) });
  if (!r.ok) throw new Error(String(r.status));
}

export function SurveyForm() {
  const t = useT();
  const [a, setA] = useState<Answers>(EMPTY);
  const [state, setState] = useState<"idle" | "sending" | "sent" | "queued" | "error">("idle");
  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => setA((x) => ({ ...x, [k]: v }));

  // Answers saved while the server was offline are sent on the next visit.
  useEffect(() => {
    if (!API) return;
    const q = JSON.parse(localStorage.getItem(QUEUE) ?? "[]") as Answers[];
    if (!q.length) return;
    Promise.allSettled(q.map(send)).then((r) => {
      const left = q.filter((_, i) => r[i]!.status === "rejected");
      localStorage.setItem(QUEUE, JSON.stringify(left));
    });
  }, []);

  const complete = a.role && a.groups && a.share && a.wouldUse > 0;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!complete) return;
    setState("sending");
    const queue = () => {
      const q = JSON.parse(localStorage.getItem(QUEUE) ?? "[]") as Answers[];
      localStorage.setItem(QUEUE, JSON.stringify([...q, a]));
      setState("queued");
    };
    if (!API) return queue();
    try {
      await send(a);
      setState("sent");
    } catch {
      queue();
    }
  };

  if (state === "sent" || state === "queued") {
    return (
      <div className="card p-8 text-center sm:p-12">
        <p className="text-5xl">✓</p>
        <h2 className="mt-4 text-2xl font-bold"><L id="Terima kasih." en="Thank you." /></h2>
        <p className="mx-auto mt-3 max-w-md text-muted">
          {state === "sent" ? (
            <L id="Jawabanmu sudah masuk dan akan membentuk Aldgate." en="Your answers are in and will shape Aldgate." />
          ) : (
            <L id="Jawabanmu tersimpan di perangkat ini dan akan terkirim otomatis saat server Aldgate online." en="Your answers are saved on this device and will be sent automatically when the Aldgate server is online." />
          )}
        </p>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(t("Isi survei arisan 1 menit ini, untuk aplikasi arisan tanpa bendahara pegang uang: ", "Take this 1 minute arisan survey, for an arisan app where no treasurer holds the money: ") + "https://aldgate-five.vercel.app/survei")}`}
          className="btn btn-primary mt-8"
          target="_blank" rel="noreferrer"
        >
          <L id="Bagikan ke grup WhatsApp" en="Share to a WhatsApp group" />
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <Q n={1} id="Kamu pernah ikut arisan?" en="Have you been in an arisan?">
        <Choices value={a.role} onChange={(v) => set("role", v as Answers["role"])} options={[
          ["member", "Ya, sebagai anggota", "Yes, as a member"],
          ["treasurer", "Ya, sebagai bendahara", "Yes, as the treasurer"],
          ["never", "Belum pernah", "Never"],
          ["other", "Sejenisnya (ajo, chama, tanda)", "Something similar (ajo, chama, tanda)"],
        ]} />
      </Q>
      <Q n={2} id="Berapa arisan yang kamu ikuti sekarang?" en="How many are you in right now?">
        <Choices value={a.groups} onChange={(v) => set("groups", v as Answers["groups"])} options={[["0", "0", "0"], ["1", "1", "1"], ["2-3", "2 sampai 3", "2 to 3"], ["4+", "4 atau lebih", "4 or more"]]} />
      </Q>
      <Q n={3} id="Setoran per putaran biasanya" en="Usual share per round">
        <Choices value={a.share} onChange={(v) => set("share", v as Answers["share"])} options={[["<100k", "Di bawah Rp100 rb", "Under Rp100k"], ["100-500k", "Rp100 rb sampai 500 rb", "Rp100k to 500k"], ["500k-1m", "Rp500 rb sampai 1 jt", "Rp500k to 1m"], [">1m", "Di atas Rp1 jt", "Over Rp1m"]]} />
      </Q>
      <Q n={4} id="Masalah yang pernah kamu alami (pilih semua)" en="Problems you've had (pick all)">
        <div className="grid gap-2 sm:grid-cols-2">
          {[
            ["treasurer_ran", "Bendahara kabur atau uang hilang", "Treasurer ran or money vanished"],
            ["late_payers", "Anggota telat setor", "Members paying late"],
            ["early_winner_quit", "Yang sudah dapat berhenti setor", "Early winners stopped paying"],
            ["record_disputes", "Ribut soal catatan siapa sudah setor", "Arguments over who paid"],
            ["cash_hassle", "Repot kumpul uang tunai atau transfer", "Hassle collecting cash or transfers"],
            ["none", "Tidak pernah ada masalah", "Never had a problem"],
          ].map(([v, id, en]) => {
            const on = a.problems.includes(v!);
            return (
              <button type="button" key={v} aria-pressed={on}
                onClick={() => set("problems", on ? a.problems.filter((x) => x !== v) : [...a.problems, v!])}
                className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${on ? "border-jade bg-jade-soft font-semibold text-jade" : "border-line bg-white hover:border-ink/40"}`}>
                <L id={id!} en={en!} />
              </button>
            );
          })}
        </div>
      </Q>
      <Q n={5} id="Seberapa mungkin kamu memakai arisan di mana tidak ada yang memegang uang?" en="How likely would you use an arisan where nobody holds the money?">
        <div className="flex gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <button type="button" key={n} aria-pressed={a.wouldUse === n} onClick={() => set("wouldUse", n)}
              className={`h-12 flex-1 rounded-2xl border font-mono text-lg font-bold transition ${a.wouldUse === n ? "border-jade bg-jade text-white" : "border-line bg-white hover:border-ink/40"}`}>
              {n}
            </button>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted"><L id="Tidak mungkin" en="Unlikely" /><L id="Pasti" en="Definitely" /></div>
      </Q>
      <Q n={6} id="Apa yang membuatmu ragu? (boleh kosong)" en="What would make you hesitate? (optional)">
        <textarea value={a.worry} onChange={(e) => set("worry", e.target.value.slice(0, 400))} rows={3}
          className="w-full rounded-2xl border border-line bg-white p-4 outline-none focus:border-jade" />
      </Q>
      <Q n={7} id="Kota atau daerah (boleh kosong)" en="City or region (optional)">
        <input value={a.region} onChange={(e) => set("region", e.target.value.slice(0, 60))}
          className="h-12 w-full rounded-2xl border border-line bg-white px-4 outline-none focus:border-jade" />
      </Q>
      <div className="flex flex-col items-start gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-muted"><L id="Tanpa nama, tanpa nomor telepon." en="No name, no phone number." /></p>
        <button type="submit" disabled={!complete || state === "sending"} className="btn btn-primary disabled:cursor-not-allowed disabled:opacity-40">
          {state === "sending" ? <L id="Mengirim…" en="Sending…" /> : <L id="Kirim jawaban" en="Send answers" />}
        </button>
      </div>
    </form>
  );
}

function Q({ n, id, en, children }: { n: number; id: string; en: string; children: React.ReactNode }) {
  return (
    <fieldset className="card p-6">
      <legend className="sr-only"><L id={id} en={en} /></legend>
      <p className="font-semibold"><span className="mr-2 font-mono text-sm text-jade">{n}.</span><L id={id} en={en} /></p>
      <div className="mt-4">{children}</div>
    </fieldset>
  );
}

function Choices({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[][] }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {options.map(([v, id, en]) => (
        <button type="button" key={v} aria-pressed={value === v} onClick={() => onChange(v!)}
          className={`rounded-2xl border px-4 py-3 text-left text-sm transition ${value === v ? "border-jade bg-jade-soft font-semibold text-jade" : "border-line bg-white hover:border-ink/40"}`}>
          <L id={id!} en={en!} />
        </button>
      ))}
    </div>
  );
}
