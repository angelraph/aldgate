import type { MetadataRoute } from "next";
import { MAINNET } from "@/lib/chain";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: MAINNET ? "Aldgate Mainnet · Arisan tanpa pegang uang" : "Aldgate · Arisan tanpa pegang uang",
    short_name: MAINNET ? "Aldgate Main" : "Aldgate",
    description: "Arisan di Fiber Network. Setoran terkunci untuk penerima giliran, lunas bersama atau kembali bersama. Tidak ada yang memegang uang.",
    lang: "id",
    start_url: "/saya",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0b1410",
    theme_color: "#0b1410",
    categories: ["finance", "social"],
    icons: [
      { src: "/pwa/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/pwa/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/pwa/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Arisanku", url: "/saya", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "Dompet", url: "/dompet", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
      { name: "Buat arisan", url: "/buat", icons: [{ src: "/pwa/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
