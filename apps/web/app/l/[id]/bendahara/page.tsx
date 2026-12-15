import type { Metadata } from "next";
import { Treasurer } from "./Treasurer";

export const metadata: Metadata = { title: "Bendahara", description: "Undang anggota, buka putaran, ingatkan yang belum setor. Bendahara tidak pernah memegang uang." };

export default function Page() {
  return (
    <section className="mx-auto max-w-5xl px-5 pb-24 pt-28 sm:pt-32">
      <Treasurer />
    </section>
  );
}
