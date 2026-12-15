import type { Metadata } from "next";
import Link from "next/link";
import { L } from "@/lib/lang";

export const metadata: Metadata = { title: "Tidak ada sinyal", robots: { index: false } };

export default function Offline() {
  return (
    <section className="mx-auto max-w-xl px-5 pb-24 pt-32 text-center">
      <p className="eyebrow text-jade"><L id="Tidak ada sinyal" en="No signal" /></p>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">
        <L id="Uangmu aman walau kamu offline." en="Your money is safe while you are offline." />
      </h1>
      <p className="mt-4 text-muted">
        <L
          id="Setoran yang sudah terkunci tetap terkunci untuk penerima, dan kembali sendiri kalau putaran tidak lengkap. Buka lagi Aldgate saat ada sinyal."
          en="Shares already locked stay locked for the recipient, and come back on their own if the round does not complete. Open Aldgate again when you have signal."
        />
      </p>
      <Link href="/saya" className="btn btn-primary mt-8"><L id="Coba lagi" en="Try again" /></Link>
    </section>
  );
}
