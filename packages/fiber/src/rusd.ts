// Testnet RUSD as published in the Fiber v0.10.1 "Transfer Stablecoins" guide
// (https://www.fiber.world/docs/quick-start/transfer-stablecoin). The v0.10.1
// testnet config ships the matching cell dependency.

export interface FiberScript {
  code_hash: `0x${string}`;
  hash_type: "type" | "data" | "data1" | "data2";
  args: `0x${string}`;
}

export const TESTNET_RUSD: FiberScript = {
  code_hash: "0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a",
  hash_type: "type",
  args: "0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b",
};

/** Invoice currency code for testnet. Not "RUSD": the asset is chosen by udt_type_script. */
export const TESTNET_CURRENCY = "Fibt" as const;

export function sameScript(a: FiberScript | null | undefined, b: FiberScript | null | undefined): boolean {
  if (!a || !b) return false;
  return (
    a.code_hash.toLowerCase() === b.code_hash.toLowerCase() &&
    a.hash_type === b.hash_type &&
    a.args.toLowerCase() === b.args.toLowerCase()
  );
}
