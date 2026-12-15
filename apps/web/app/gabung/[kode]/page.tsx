import type { Metadata } from "next";
import { Join } from "./Join";

export const metadata: Metadata = {
  title: "Gabung arisan",
  description: "Kamu diundang ke arisan di Aldgate. Uangnya tidak dipegang siapa pun: lunas bersama atau kembali bersama.",
};

export default function Page() {
  return (
    <section className="mx-auto max-w-2xl px-5 pb-24 pt-28 sm:pt-32">
      <Join />
    </section>
  );
}
