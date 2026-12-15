import { describe, expect, it } from "vitest";
import { commitSeed, draw, newSeed, verifyDraw } from "../src/kocok.ts";
import { newPreimage, preimageMatches } from "../src/hash.ts";

const members = ["ani", "budi", "citra", "dewi", "eko"];

describe("kocok draw", () => {
  it("is deterministic and ignores input order", async () => {
    const { seed } = await newSeed();
    const entropy = [(await newPreimage()).paymentHash, (await newPreimage()).paymentHash];
    const a = await draw({ seed, roundNumber: 2, entropy, eligibleMemberIds: members });
    const b = await draw({
      seed,
      roundNumber: 2,
      entropy: [...entropy].reverse().map((h) => h.toUpperCase().replace("0X", "0x")),
      eligibleMemberIds: [...members].reverse(),
    });
    expect(b.winnerId).toBe(a.winnerId);
    expect(b.digest).toBe(a.digest);
    expect(members).toContain(a.winnerId);
  });

  it("changes with the round number and entropy", async () => {
    const { seed } = await newSeed();
    const digests = new Set<string>();
    for (let r = 1; r <= 10; r++) {
      const { paymentHash } = await newPreimage();
      digests.add((await draw({ seed, roundNumber: r, entropy: [paymentHash], eligibleMemberIds: members })).digest);
    }
    expect(digests.size).toBe(10);
  });

  it("spreads winners across members", async () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 500; i++) {
      const { seed } = await newSeed();
      const { winnerId } = await draw({ seed, roundNumber: 1, entropy: [], eligibleMemberIds: members });
      counts.set(winnerId, (counts.get(winnerId) ?? 0) + 1);
    }
    for (const m of members) expect(counts.get(m) ?? 0).toBeGreaterThan(50);
  });

  it("verifies against the commitment and catches a swapped seed or winner", async () => {
    const { seed, commitment } = await newSeed();
    const entropy = [(await newPreimage()).paymentHash];
    const result = await draw({ seed, roundNumber: 1, entropy, eligibleMemberIds: members });
    const base = { seed, commitment, roundNumber: 1, entropy, eligibleMemberIds: members };

    expect((await verifyDraw({ ...base, claimedWinnerId: result.winnerId })).ok).toBe(true);

    const other = members.find((m) => m !== result.winnerId)!;
    expect((await verifyDraw({ ...base, claimedWinnerId: other })).ok).toBe(false);

    const fake = await newSeed();
    expect((await verifyDraw({ ...base, seed: fake.seed, claimedWinnerId: result.winnerId })).ok).toBe(false);
    expect(await commitSeed(seed)).toBe(commitment);
  });

  it("refuses an empty draw", async () => {
    const { seed } = await newSeed();
    await expect(draw({ seed, roundNumber: 1, entropy: [], eligibleMemberIds: [] })).rejects.toThrow();
  });
});

describe("preimages", () => {
  it("hash matches its own preimage only", async () => {
    const a = await newPreimage();
    const b = await newPreimage();
    expect(await preimageMatches(a.preimage, a.paymentHash)).toBe(true);
    expect(await preimageMatches(b.preimage, a.paymentHash)).toBe(false);
  });
});
