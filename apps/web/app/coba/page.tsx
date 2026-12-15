import type { Metadata } from "next";
import { NextPage, PageHero, Section } from "@/components/Page";
import { TryRoom } from "./TryRoom";
import { LiveRoom } from "./LiveRoom";

export const metadata: Metadata = { title: "Coba 2 menit", description: "Ikut satu putaran arisan Aldgate bersama empat anggota bot. Lihat pot lunas bersama, atau kembali bersama saat ada yang menghilang." };

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Coba 2 menit" eyebrowEn="Try it in 2 minutes"
        titleId={<>Ikut satu putaran. <span className="text-muted">Lalu buat seseorang menghilang.</span></>}
        titleEn={<>Join one round. <span className="text-muted">Then make someone vanish.</span></>}
        leadId="Kamu satu dari lima anggota. Bayar setoranmu dan lihat pot terisi. Jalankan lagi dengan satu anggota yang tidak pernah setor, dan lihat uangmu kembali."
        leadEn="You are one of five members. Pay your share and watch the pot fill. Run it again with one member who never pays, and watch your money come back."
      />
      <Section>
        <div className="space-y-8">
          <LiveRoom />
          <TryRoom />
        </div>
      </Section>
      <NextPage href="/cara-kerja" id="Cara kerjanya" en="How it works" />
    </>
  );
}
