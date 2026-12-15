import type { Metadata } from "next";
import { Rapor } from "./Rapor";

export const metadata: Metadata = { title: "Rapor", description: "Riwayat setoran satu anggota di semua arisan Aldgate, dihitung dari catatan berantai." };

export default function Page() {
  return (
    <section className="mx-auto max-w-4xl px-5 pb-24 pt-28 sm:pt-32">
      <Rapor />
    </section>
  );
}
