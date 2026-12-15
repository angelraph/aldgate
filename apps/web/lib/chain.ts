// Which CKB network this build of the site runs on. The same code is deployed
// twice: aldgate-five.vercel.app (testnet, free test CKB, judge room) and
// aldgate-mainnet.vercel.app (mainnet, real CKB from the member's own wallet).
// Safe to import from server and client components.

export const CHAIN: "testnet" | "mainnet" = process.env.NEXT_PUBLIC_CHAIN === "mainnet" ? "mainnet" : "testnet";
export const MAINNET = CHAIN === "mainnet";

export const SITE_TESTNET = "https://aldgate-five.vercel.app";
export const SITE_MAINNET = "https://aldgate-mainnet.vercel.app";
export const SITE = MAINNET ? SITE_MAINNET : SITE_TESTNET;
export const OTHER_SITE = MAINNET ? SITE_TESTNET : SITE_MAINNET;

/**
 * The testnet coordinator. The public proof (live numbers, judge room, draw
 * checker, survey) always lives on testnet, so the mainnet site reads it too.
 */
export const TESTNET_API = process.env.NEXT_PUBLIC_TESTNET_API_URL ?? (MAINNET ? undefined : process.env.NEXT_PUBLIC_API_URL);

/** Reference rate the coordinator uses: Rp16.500 is one whole token. */
export const IDR_PER_TOKEN = 16_500;
