import type { Metadata } from "next";
import { PageHero, Section } from "@/components/Page";
import { SurveyForm } from "./SurveyForm";

export const metadata: Metadata = { title: "Survei", description: "Survei arisan satu menit. Bantu kami membangun arisan di mana tidak ada yang memegang uang." };

export default function Page() {
  return (
    <>
      <PageHero
        eyebrowId="Survei, 1 menit" eyebrowEn="Survey, 1 minute"
        titleId={<>Ceritakan arisanmu. <span className="text-muted">Tujuh pertanyaan.</span></>}
        titleEn={<>Tell us about your arisan. <span className="text-muted">Seven questions.</span></>}
        leadId="Kami membangun Aldgate untuk orang yang benar-benar ikut arisan. Jawabanmu menentukan apa yang kami bangun berikutnya."
        leadEn="We are building Aldgate for people who are actually in an arisan. Your answers decide what we build next."
      />
      <Section>
        <div className="mx-auto max-w-2xl">
          <SurveyForm />
        </div>
      </Section>
    </>
  );
}
