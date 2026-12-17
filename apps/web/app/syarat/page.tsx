import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { PageHero, Section } from "@/components/Page";
import { MAINNET } from "@/lib/chain";

export const metadata: Metadata = { title: "Syarat", description: "Syarat penggunaan Aldgate selama masa uji coba." };

const ITEMS: [string, string, string, string][] = [
  MAINNET
    ? ["Uji coba mainnet", "Mainnet pilot", "Situs ini memakai CKB sungguhan di CKB mainnet. Ini masih uji coba awal: pakai jumlah kecil yang siap kamu tanggung kalau hilang. CKB-mu tetap di dompetmu sendiri; Aldgate tidak pernah memegangnya. Untuk mencoba tanpa uang sungguhan, pakai situs testnet.", "This site uses real CKB on CKB mainnet. It is an early pilot: use small amounts you can afford to lose. Your CKB stays in your own wallet; Aldgate never holds it. To try without real money, use the testnet site."]
    : ["Masa testnet", "Testnet period", "Situs ini berjalan di CKB testnet. Token testnet tidak bernilai dan tidak bisa ditukar ke uang sungguhan. Ada juga situs mainnet terpisah yang memakai CKB sungguhan.", "This site runs on CKB testnet. Testnet tokens have no value and cannot be exchanged for real money. A separate mainnet site uses real CKB."],
  ["Bukan lembaga keuangan", "Not a financial institution", "Aldgate tidak menampung dana, tidak memberi pinjaman, dan tidak menjanjikan imbal hasil. Kami menyediakan perangkat lunak yang mengatur pembayaran langsung antar anggota.", "Aldgate holds no funds, makes no loans and promises no returns. We provide software that coordinates payments directly between members."],
  ["Tanggung jawab anggota", "Members' responsibility", "Kamu bertanggung jawab atas perangkat, passkey, dan saluran Fiber milikmu. Ikut arisan berarti setuju menyetor setiap putaran sampai giliran semua anggota selesai.", "You are responsible for your device, passkey and Fiber channel. Joining a circle means agreeing to pay every round until everyone has had their turn."],
  ["Batas jaminan", "Guarantee limits", "Jaminan bergulir menutup satu putaran yang bolong per anggota. Kerugian di luar itu tidak ditanggung Aldgate.", "The rolling guarantee covers one missed round per member. Losses beyond that are not covered by Aldgate."],
  ["Perubahan", "Changes", "Syarat ini akan ditinjau dengan nasihat hukum sebelum Aldgate melangkah lebih jauh dari uji coba, dan perubahan diumumkan di halaman Kabar.", "These terms will be reviewed with legal advice before Aldgate goes beyond its pilot, and changes will be announced on the Changelog page."],
];
const LEAD_ID = "Berlaku untuk uji coba testnet dan mainnet, 17 Desember 2026.";
const LEAD_EN = "Applies to the testnet and mainnet pilot, 17 December 2026.";

export default function Page() {
  return (
    <>
      <PageHero eyebrowId="Syarat" eyebrowEn="Terms" titleId="Syarat penggunaan." titleEn="Terms of use." leadId={LEAD_ID} leadEn={LEAD_EN} />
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
