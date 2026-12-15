import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { LANG_BOOT, LangProvider } from "@/lib/lang";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { PwaRegister } from "@/components/PwaRegister";
import "./globals.css";

// Self-hosted subsets (Latin, Latin-1, punctuation, arrows, check marks), cut
// from the full Geist and Instrument Serif files. About half the bytes.
// Sans and mono show above the fold, so they preload. The serif italic only
// appears further down the landing page, so it loads when needed.
const sans = localFont({
  src: "./fonts/geist-sans-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-sans",
  display: "swap",
  fallback: ["ui-sans-serif", "system-ui", "sans-serif"],
});
const mono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  weight: "100 900",
  variable: "--font-geist-mono",
  display: "swap",
  adjustFontFallback: false,
  fallback: ["ui-monospace", "monospace"],
});
const serif = localFont({
  src: "./fonts/instrument-serif-italic-latin.woff2",
  weight: "400",
  style: "italic",
  variable: "--font-instrument-serif",
  display: "swap",
  preload: false,
  adjustFontFallback: "Times New Roman",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://aldgate-five.vercel.app"),
  title: { default: "Aldgate · Arisan tanpa pegang uang", template: "%s · Aldgate" },
  description:
    "Arisan di Fiber Network: setiap setoran terkunci untuk penerima giliran, lunas bersama atau kembali bersama. Tidak ada bendahara yang memegang uang.",
  openGraph: {
    title: "Aldgate · Arisan tanpa pegang uang",
    description: "Save together. Nobody holds the pot. Rotating savings circles on Fiber Network.",
    type: "website",
  },
};

export const viewport: Viewport = { themeColor: "#0b1410", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning className={`${sans.variable} ${mono.variable} ${serif.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: LANG_BOOT }} />
      </head>
      <body>
        <LangProvider>
          <Nav />
          <main>{children}</main>
          <Footer />
          <PwaRegister />
        </LangProvider>
      </body>
    </html>
  );
}
