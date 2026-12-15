import type { NextConfig } from "next";

// Pages that run a Fiber node in the browser need cross-origin isolation
// (SharedArrayBuffer for the WASM node). Marketing pages do not, so they keep
// normal headers and load third-party fonts and images freely.
const isolated = ["/coba", "/buat", "/gabung/:path*", "/l/:path*", "/saya", "/dompet"];

const config: NextConfig = {
  transpilePackages: ["@aldgate/fiber"],
  poweredByHeader: false,
  // Dev only: a second local origin gives a second browser wallet for tests.
  allowedDevOrigins: ["127.0.0.1"],
  async headers() {
    return isolated.map((source) => ({
      source,
      headers: [
        { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        { key: "Cross-Origin-Embedder-Policy", value: "require-corp" },
      ],
    }));
  },
};

export default config;
