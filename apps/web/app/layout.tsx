import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Instrument_Serif } from "next/font/google";
import { LangProvider } from "@/lib/lang";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import "./globals.css";

const serif = Instrument_Serif({ subsets: ["latin"], weight: "400", style: ["normal", "italic"], variable: "--font-instrument-serif" });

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
    <html lang="id" className={`${GeistSans.variable} ${GeistMono.variable} ${serif.variable}`}>
      <body>
        <LangProvider>
          <Nav />
          <main>{children}</main>
          <Footer />
        </LangProvider>
      </body>
    </html>
  );
}
