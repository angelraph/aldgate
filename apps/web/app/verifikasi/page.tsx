import type { Metadata } from "next";
import { NextPage, PageHero, Section } from "@/components/Page";
import { Verifier } from "./Verifier";

export const metadata: Metadata = { title: "Verifikasi", description: "Periksa sendiri catatan berantai dan undian kocok sebuah arisan Aldgate, langsung di perambanmu." };

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Verifikasi" eyebrowEn="Verify"
        titleId={<>Periksa sendiri. <span className="text-muted">Di perambanmu.</span></>}
        titleEn={<>Check it yourself. <span className="text-muted">In your browser.</span></>}
        leadId="Halaman ini menghitung ulang setiap hash catatan arisan, mencocokkan benih undian dengan komitmen awalnya, dan mengulang setiap kocok. Tidak ada yang dikirim ke server. Coba juga tombol curang untuk melihat rantainya putus."
        leadEn="This page recomputes every hash in a circle's record, matches the draw seed with its opening commitment, and reruns every draw. Nothing is sent to a server. Try the cheat button to watch the chain break."
      />
      <Section>
        <Verifier />
      </Section>
      <NextPage href="/bukti" id="Semua bukti, testnet dan mainnet" en="All the proof, testnet and mainnet" />
    </>
  );
}
