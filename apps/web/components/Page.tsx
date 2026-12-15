import Link from "next/link";
import type { ReactNode } from "react";
import { L } from "@/lib/lang";
import { Ribbons } from "@/components/motion/Ribbons";
import { Reveal } from "@/components/motion/Reveal";

/** Top of every standalone page: the forest hero from the landing, with the
 *  kawung pattern, glow and ribbons, a big two-tone title and an intro. */
export function PageHero(p: {
  eyebrowId: string; eyebrowEn: string;
  titleId: ReactNode; titleEn: ReactNode;
  leadId?: ReactNode; leadEn?: ReactNode;
  dark?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="relative overflow-hidden bg-forest text-white">
      <div className="pat-kawung absolute inset-0 opacity-70 fade-mask-b" />
      <div className="absolute -left-32 -top-40 h-[440px] w-[440px] rounded-full bg-jade-glow/20 blur-[110px]" />
      <div className="absolute -right-24 top-24 h-[360px] w-[360px] rounded-full bg-brass/15 blur-[110px]" />
      <Ribbons className="opacity-70" />
      <div className="wrap relative pb-16 pt-16 md:pb-24 md:pt-24">
        <p className="eyebrow animate-rise text-brass"><L id={p.eyebrowId} en={p.eyebrowEn} /></p>
        <h1 className="mt-5 max-w-4xl animate-rise text-5xl font-bold leading-[1.02] tracking-tight [animation-delay:80ms] sm:text-6xl lg:text-7xl [&_.text-muted]:text-white/45">
          <L id={p.titleId} en={p.titleEn} />
        </h1>
        {p.leadId && (
          <p className="mt-6 max-w-2xl animate-rise text-lg leading-relaxed text-white/70 [animation-delay:160ms] sm:text-xl">
            <L id={p.leadId} en={p.leadEn} />
          </p>
        )}
        {p.children && <div className="animate-rise [animation-delay:240ms]">{p.children}</div>}
      </div>
      <div className="hairline-glow relative" />
    </section>
  );
}

export function Section({ children, tone, className = "" }: { children: ReactNode; tone?: "white" | "dark" | "jade"; className?: string }) {
  const bg = tone === "white" ? "bg-white" : tone === "dark" ? "bg-forest text-white" : tone === "jade" ? "bg-jade text-white" : "";
  return (
    <section className={`relative overflow-hidden ${bg} py-16 md:py-24 ${className}`}>
      {tone === "dark" && <div className="pat-grid pointer-events-none absolute inset-0 text-white/[0.035] radial-fade" />}
      {!tone && <div className="pat-dots pointer-events-none absolute right-0 top-0 h-64 w-1/3 text-jade/15 fade-mask-b" />}
      <Reveal className="wrap relative">{children}</Reveal>
    </section>
  );
}

export function H2({ id, en, sub, subEn }: { id: ReactNode; en: ReactNode; sub?: ReactNode; subEn?: ReactNode }) {
  return (
    <h2 className="max-w-3xl text-3xl font-bold tracking-tight sm:text-5xl">
      <L id={id} en={en} />
      {sub && <> <span className="opacity-55"><L id={sub} en={subEn} /></span></>}
    </h2>
  );
}

export function NextPage({ href, id, en }: { href: string; id: string; en: string }) {
  return (
    <section className="border-t border-line">
      <Link href={href} className="wrap group flex items-center justify-between py-10">
        <span>
          <span className="eyebrow text-muted"><L id="Berikutnya" en="Next" /></span>
          <span className="mt-2 block text-2xl font-bold tracking-tight sm:text-3xl"><L id={id} en={en} /></span>
        </span>
        <span className="grid h-12 w-12 place-items-center rounded-full border border-line transition group-hover:border-ink group-hover:bg-ink group-hover:text-paper">→</span>
      </Link>
    </section>
  );
}

export function Pill({ children, tone = "jade" }: { children: ReactNode; tone?: "jade" | "brass" | "signal" | "muted" }) {
  const c = {
    jade: "bg-jade-soft text-jade",
    brass: "bg-brass-soft text-[#8a6414]",
    signal: "bg-[#f8dcdc] text-signal",
    muted: "bg-ink/5 text-muted",
  }[tone];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${c}`}>{children}</span>;
}
