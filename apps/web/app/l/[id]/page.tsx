import type { Metadata } from "next";
import { CircleScreen } from "./CircleScreen";

export const metadata: Metadata = { title: "Arisan", description: "Putaran, anggota, dan catatan berantai satu arisan Aldgate." };

export default function Page() {
  return (
    <section className="mx-auto max-w-6xl px-5 pb-24 pt-28 sm:pt-32">
      <CircleScreen />
    </section>
  );
}
