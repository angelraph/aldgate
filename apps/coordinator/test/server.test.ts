import { describe, expect, it } from "vitest";
import { TESTNET_RUSD } from "@aldgate/fiber";
import { decodeUdt } from "../src/server.js";

describe("decodeUdt", () => {
  it("reads the molecule Script that parse_invoice returns for RUSD", () => {
    const hex =
      "0x550000001000000030000000310000001142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a0120000000878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b";
    expect(decodeUdt(hex)).toEqual(TESTNET_RUSD);
  });
});
