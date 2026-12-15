import type { Metadata } from "next";
import { L } from "@/lib/lang";
import { H2, NextPage, PageHero, Section } from "@/components/Page";
import { LazyDotMap } from "@/components/motion/LazyVisuals";

export const metadata: Metadata = { title: "Tentang", description: "Kenapa Aldgate dibuat, untuk siapa, dan siapa yang membangunnya." };

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Tentang" eyebrowEn="About"
        titleId={<>Arisan sudah ada sebelum bank. <span className="text-muted">Ia hanya butuh pintu yang lebih kuat.</span></>}
        titleEn={<>Arisan is older than banks. <span className="text-muted">It just needs a stronger gate.</span></>}
      />
      <Section tone="white">
        <div className="grid gap-12 lg:grid-cols-2">
          <div className="prose-al">
            <p><L id="Hampir setiap keluarga di Indonesia pernah ikut arisan: ibu-ibu RT, teman kantor, keluarga besar, pedagang pasar. Di Nigeria namanya ajo atau esusu, di Kenya chama, di Meksiko tanda, di India chit fund. Satu miliar orang menabung bersama dengan cara ini." en="Almost every family in Indonesia has been in an arisan: neighbourhood groups, office friends, the extended family, market traders. In Nigeria it is ajo or esusu, in Kenya chama, in Mexico tanda, in India chit fund. A billion people save together this way." /></p>
            <p><L id="Arisan bekerja karena orang saling kenal. Ia rusak ketika satu orang yang memegang uang ternyata tidak bisa dipercaya, atau ketika arisan pindah ke grup WhatsApp yang anggotanya tidak saling kenal." en="Arisan works because people know each other. It breaks when the one person holding the money turns out to be untrustworthy, or when the arisan moves to a WhatsApp group of strangers." /></p>
            <p><L id="Aldgate menyimpan semua yang baik dari arisan, yaitu kumpul, urutan, dan saling tagih, dan membuang satu hal yang membuatnya berbahaya: uang yang dipegang satu orang." en="Aldgate keeps everything good about arisan, the meet-ups, the order and the friendly nudging, and drops the one thing that makes it dangerous: money held by one person." /></p>
          </div>
          <div className="grid content-start gap-4 sm:grid-cols-2">
            {[
              ["1 miliar", "1 billion", "orang menabung lewat arisan dan sejenisnya", "people save through rotating circles"],
              ["Rp6 M", "Rp6 bn", "kerugian satu kasus arisan online di Malang", "lost in one Malang online arisan case"],
              ["0", "0", "proyek lain di Fiber atau CKB yang melakukan ini", "other Fiber or CKB projects doing this"],
              ["~3 dtk", "~3 s", "dari setoran terakhir sampai pot sampai", "from the last share to the pot landing"],
            ].map(([a, b, c, d]) => (
              <div key={c} className="rounded-3xl bg-paper p-6">
                <p className="font-mono text-3xl font-bold"><L id={a} en={b} /></p>
                <p className="mt-2 text-sm text-muted"><L id={c} en={d} /></p>
              </div>
            ))}
          </div>
        </div>
      </Section>
      <Section tone="dark">
        <H2 id="Dari Medan sampai Jayapura." en="From Medan to Jayapura." />
        <LazyDotMap className="mt-12 w-full" />
      </Section>
      <Section>
        <H2 id="Nama" en="The name" />
        <div className="prose-al mt-6 max-w-3xl">
          <p><L id="Aldgate adalah salah satu gerbang tua kota London. Kami suka gambarnya: lingkaran anggota yang menutup menjadi gerbang. Gerbang itu hanya terbuka ketika lingkarannya lengkap." en="Aldgate is one of the old gates of the City of London. We like the picture: a ring of members that closes into a gate. The gate only opens when the circle is complete." /></p>
        </div>
      </Section>
      <Section tone="white">
        <H2 id="Siapa kami" en="Who we are" />
        <div className="prose-al mt-6 max-w-3xl">
          <p><L id="Aldgate dibangun untuk hackathon Fiber Network 'Show Me the Use Case' oleh Nervos Community Catalyst, Desember 2026. Kami sedang mencari rekan: pengembang yang paham Fiber, dan pengurus arisan sungguhan yang mau mencobanya bersama anggotanya." en="Aldgate is being built for the Fiber Network 'Show Me the Use Case' hackathon by Nervos Community Catalyst, December 2026. We are looking for teammates: a developer who knows Fiber, and a real arisan organiser willing to try it with their members." /></p>
          <p><L id="Kode terbuka di GitHub. Hubungi kami lewat issue di repositori." en="The code is open on GitHub. Reach us through an issue on the repository." /></p>
        </div>
        <a href="https://github.com/angelraph/aldgate" className="btn btn-primary mt-8">github.com/angelraph/aldgate ↗</a>
      </Section>
      <NextPage href="/kabar" id="Kabar terbaru" en="What's new" />
    </>
  );
}
