import type { Metadata } from "next";
import { Mine } from "./Mine";

export const metadata: Metadata = { title: "Arisanku", description: "Arisan yang kamu ikuti di perangkat ini, dan rapor setoranmu." };

export default function Page() {
  return (
    <section className="mx-auto max-w-4xl px-5 pb-24 pt-28 sm:pt-32">
      <Mine />
    </section>
  );
}
