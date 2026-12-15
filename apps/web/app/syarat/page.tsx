import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Syarat", description: "Syarat penggunaan Aldgate selama masa testnet." };

const ITEMS: [string, string, string, string][] = [
  ["Masa testnet", "Testnet period", "Aldgate saat ini berjalan di CKB testnet. Token testnet tidak bernilai dan tidak bisa ditukar ke uang sungguhan.", "Aldgate currently runs on CKB testnet. Testnet tokens have no value and cannot be exchanged for real money."],
  ["Bukan lembaga keuangan", "Not a financial institution", "Aldgate tidak menampung dana, tidak memberi pinjaman, dan tidak menjanjikan imbal hasil. Kami menyediakan perangkat lunak yang mengatur pembayaran langsung antar anggota.", "Aldgate holds no funds, makes no loans and promises no returns. We provide software that coordinates payments directly between members."],
  ["Tanggung jawab anggota", "Members' responsibility", "Kamu bertanggung jawab atas perangkat, passkey, dan saluran Fiber milikmu. Ikut arisan berarti setuju menyetor setiap putaran sampai giliran semua anggota selesai.", "You are responsible for your device, passkey and Fiber channel. Joining a circle means agreeing to pay every round until everyone has had their turn."],
  ["Batas jaminan", "Guarantee limits", "Jaminan bergulir menutup satu putaran yang bolong per anggota. Kerugian di luar itu tidak ditanggung Aldgate.", "The rolling guarantee covers one missed round per member. Losses beyond that are not covered by Aldgate."],
  ["Perubahan", "Changes", "Syarat ini akan diperbarui sebelum Aldgate memakai uang sungguhan, setelah nasihat hukum.", "These terms will be updated before Aldgate handles real money, after legal advice."],
];

export default function Page() {
  return (
    <>
      <PageHero eyebrowId="Syarat" eyebrowEn="Terms" titleId="Syarat penggunaan." titleEn="Terms of use." leadId="Berlaku untuk versi testnet, 15 Desember 2026." leadEn="Applies to the testnet version, 15 December 2026." />
      <Section tone="white">
        <div className="max-w-3xl divide-y divide-line">
          {ITEMS.map(([a, b, c, d], i) => (
            <div key={a} className="py-7">
              <h2 className="text-xl font-bold"><span className="mr-3 font-mono text-sm text-jade">{i + 1}.</span><L id={a} en={b} /></h2>
              <p className="mt-3 leading-relaxed text-muted"><L id={c} en={d} /></p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
