import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { PageHero, Section } from "@/components/Page";

export const metadata: Metadata = { title: "Privasi", description: "Data apa yang disimpan Aldgate dan kenapa." };

const ITEMS: [string, string, string, string][] = [
  ["Yang kami simpan", "What we store", "Nama tampilan, nomor telepon dalam bentuk hash, pubkey node Fiber, dan hash pembayaran setiap setoran. Nomor telepon asli disegel dengan AES-256-GCM dan hanya dipakai untuk pengingat.", "Display name, phone number as a hash, Fiber node pubkey, and each share's payment hash. The real phone number is sealed with AES-256-GCM and only used for reminders."],
  ["Yang tidak kami simpan", "What we don't store", "Kunci node, frasa rahasia, passkey, atau saldo saluranmu. Semuanya tetap di perangkatmu.", "Node keys, seed phrases, passkeys or your channel balance. All of that stays on your device."],
  ["Siapa yang bisa melihat", "Who can see what", "Anggota satu arisan melihat nama, status setoran, dan hash pembayaran satu sama lain. Orang di luar arisan hanya melihat Rapor yang kamu bagikan sendiri.", "Members of a circle see each other's names, share status and payment hashes. People outside only see a Rapor you share yourself."],
  ["Analitik", "Analytics", "Tidak ada pelacak pihak ketiga dan tidak ada iklan.", "No third-party trackers and no ads."],
  ["Menghapus data", "Deleting data", "Kamu bisa meminta data dihapus setelah arisanmu selesai. Catatan berantai menyimpan hash, bukan nama atau nomor, jadi tetap bisa diperiksa tanpa data pribadimu.", "You can ask for your data to be deleted once your circle ends. The chained record keeps hashes, not names or numbers, so it stays checkable without your personal data."],
];

export default function Page() {
  return (
    <>
      <PageHero eyebrowId="Privasi" eyebrowEn="Privacy" titleId="Sesedikit mungkin." titleEn="As little as possible." leadId="Berlaku untuk uji coba testnet dan mainnet, 17 Desember 2026." leadEn="Applies to the testnet and mainnet pilot, 17 December 2026." />
      <Section tone="white">
        <div className="max-w-3xl divide-y divide-line">
          {ITEMS.map(([a, b, c, d]) => (
            <div key={a} className="py-7">
              <h2 className="text-xl font-bold"><L id={a} en={b} /></h2>
              <p className="mt-3 leading-relaxed text-muted"><L id={c} en={d} /></p>
            </div>
          ))}
        </div>
      </Section>
    </>
  );
}
