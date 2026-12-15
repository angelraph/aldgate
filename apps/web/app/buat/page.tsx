import type { Metadata } from "next";
import { PageHero, Section } from "@/components/Page";
import { CreateCircle } from "./CreateCircle";

export const metadata: Metadata = { title: "Buat arisan", description: "Rencanakan arisan Aldgate: setoran, anggota, urutan, jadwal, dan undangan WhatsApp." };

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Buat arisan" eyebrowEn="Start a circle"
        titleId={<>Atur sekali. <span className="text-muted">Tidak ada yang perlu memegang uang.</span></>}
        titleEn={<>Set it up once. <span className="text-muted">Nobody has to hold the money.</span></>}
      />
      <Section>
        <CreateCircle />
      </Section>
    </>
  );
}
