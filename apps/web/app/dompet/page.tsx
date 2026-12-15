import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { Wallet } from "./Wallet";

export const metadata: Metadata = {
  title: "Dompet Fiber",
  description: "Node Fiber sungguhan yang berjalan di browsermu, dibuka dengan passkey atau kata sandi. Tanpa frasa rahasia.",
};

export default function Page() {
  return (
    <section className="mx-auto max-w-4xl px-5 pb-24 pt-28 sm:pt-32">
      <p className="eyebrow text-jade"><L id="Dompet" en="Wallet" /></p>
      <h1 className="mt-3 text-4xl font-bold tracking-tight sm:text-5xl">
        <L id="Node Fiber di browsermu." en="A Fiber node in your browser." />
      </h1>
      <p className="mt-4 max-w-2xl text-lg text-muted">
        <L
          id="Bukan dompet titipan. Halaman ini menjalankan node Fiber sungguhan di tab ini. Kuncinya dibuka dengan passkey atau kata sandimu dan tidak pernah meninggalkan perangkatmu."
          en="Not a custodial wallet. This page runs a real Fiber node inside this tab. Its keys open with your passkey or password and never leave your device."
        />
      </p>
      <div className="mt-10">
        <Wallet />
      </div>
    </section>
  );
}
