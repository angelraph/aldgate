# Aldgate: proof log

Every run below used real Fiber nodes (fnn v0.10.1). Nothing here is simulated: invoices were issued, payments were held in real channels, and they were settled or cancelled by the nodes. Each run has a file in [docs/](docs/), and the newer ones are full evidence files you can check without trusting us.

Live totals from our testnet nodes are on [/bukti](https://aldgate-five.vercel.app/bukti). On 17 December they read 14 rounds settled, 33 shares delivered and 8 shares refunded in full.

## How to check an evidence file

Files with `"kind": "aldgate-evidence-v1"` carry the whole circle, its hash chained record and the hub's signatures. To check one:

1. **The record.** Starting from 64 zeros, recompute every event hash as `sha256(circleId|seq|type|canonical(payload)|at|prevHash)`. Each must match the next event's `prevHash`. One changed byte anywhere breaks every hash after it.
2. **The draw.** After `circle_completed`, check that `sha256(seedRevealed)` equals `seedCommitment`, then rerun every kocok draw from its `recipient_chosen` event and its entropy.
3. **The hub witness.** Check each `hub_attested` signature (Ed25519, by the `attestor` key) over `aldgate-attest-v1|round|attempt|recipient|sorted hashes|at`.
4. **The money.** For every settled share, `sha256(preimage)` is the payment hash the recipient's node settled.

[/verifikasi](https://aldgate-five.vercel.app/verifikasi) does all four in your browser, and its cheat button shows what a tampered record looks like.

## Mainnet

### A whole circle with real CKB (17 December)

- **File:** [docs/e2e-results-mainnet-ckb.json](docs/e2e-results-mainnet-ckb.json), evidence file
- **Circle:** `c_gra0Fsnrs2TFhw`, made on [aldgate-mainnet.vercel.app](https://aldgate-mainnet.vercel.app)
- **Setup:** 3 members, 2 CKB per share, drawn order, payer held keys, rolling guarantee, 7 day window
- **Wallets:** all three were Fiber nodes in browser tabs. The treasurer used their own wallet; the other two were driven by [video/mnrun.mjs](video/mnrun.mjs)
- **Result:** three rounds settled (08:38, 08:46 and 08:55 UTC), guarantees locked each round and all released, 67 events, 3 hub signatures
- **Honest note:** round 1 stayed open for 34 minutes while we fixed mainnet only bugs. Five share attempts failed in that time and were retried; no share was lost, and each one either settled or came back
- **Channel funding transactions:** [0x1eb2…5c19](https://explorer.nervos.org/transaction/0x1eb2b1d29d66481833193a786810d302841939e179d0723706ff823551bf5c19), [0x329d…361c](https://explorer.nervos.org/transaction/0x329d12a0aa65545e0158fa34b7fc716400e17f08229b904f665b03875e72361c), [0x4522…41a0](https://explorer.nervos.org/transaction/0x452268a437473fa65e85e0872260a2a684896484a8e8c93fc6180829829541a0)

## Testnet

### Rehearsal with mainnet settings (17 December)

- **File:** [docs/e2e-results-rehearsal-ckb.json](docs/e2e-results-rehearsal-ckb.json), evidence file
- **Circle:** `c_NliRGAcQ6TvCBQ`
- **Setup:** three brand new browser wallets started in clean browsers, each funded by the one tap top up; a monthly cadence with the longest collection window (12 days), so every hold sits close to Fiber's 14 day limit
- **Result:** three rounds settled, three guarantees released, 69 events, 3 hub signatures
- **What it found:** a channel left half open by a closed tab held the hub's only coin, so every later top up failed. The coordinator now abandons any channel open still unfunded after six minutes. It also checked that a second tab warns instead of starting a second node
- **Harness:** [video/rehearse.mjs](video/rehearse.mjs)

### A whole circle from three browser wallets (17 December)

- **File:** [docs/e2e-results-browser-ckb.json](docs/e2e-results-browser-ckb.json), evidence file
- **Circle:** `c_NNIM8F4jOy5dlA`
- **Result:** three new wallets, two on the live site and one local. All three rounds ran from the site, one tap per payment, and settled in 203, 151 and 62 seconds from open, including the clicks. The guarantee was locked each round and released at the end. 66 events, 3 hub signatures

### Three real browser wallets, no bots (15 December)

- **Circle:** `c_pqVmO5B7m8P-rA`
- **Result:** three wallets as Fiber nodes in three browser tabs, each funded by the top up. They created and joined the circle through the site, two paid from their browsers, and the recipient's browser settled the pot by itself (200 to 206.06 CKB). The recipient then locked their guarantee for round 2 from the same browser

### Guarantee, hub witness and fee (15 December)

- **Files:** [docs/e2e-results-upgrades-ckb.json](docs/e2e-results-upgrades-ckb.json), [docs/evidence-upgrades-ckb.json](docs/evidence-upgrades-ckb.json)
- **Circle:** `c_NDX-hpkmum8Juw`
- **Result:** a member skipped round 2 and their locked guarantee paid the share, so the recipient still got the whole pot. 62 events, 3 valid hub signatures. The Rp1,000 platform fee ran as its own hold: 5 settled, 1 lapsed with its refunded round
- **Script:** [scripts/e2e-upgrades.ts](scripts/e2e-upgrades.ts)

### Sealed bid arisan (15 December)

- **Files:** [docs/e2e-results-lelang-ckb.json](docs/e2e-results-lelang-ckb.json), [docs/evidence-lelang-ckb.json](docs/evidence-lelang-ckb.json)
- **Circle:** `c_0yV7cSgyhRlkhQ`
- **Result:** Budi's sealed bid of 1 CKB won round 1, so the other two paid 4.5 instead of 5. 56 events, chain verified
- **Script:** [scripts/e2e-lelang.ts](scripts/e2e-lelang.ts)

### Just in time inbound (15 December)

- **Files:** [docs/e2e-results-jit-ckb.json](docs/e2e-results-jit-ckb.json), [docs/evidence-jit-ckb.json](docs/evidence-jit-ckb.json)
- **Circle:** `c_Hqo9NxHVnRrE3g`
- **Result:** Ani could receive only 9.70 CKB of a 10 CKB pot. The hub opened a new channel to her in 101 seconds, before collection, and the round settled
- **Script:** [scripts/e2e-jit.ts](scripts/e2e-jit.ts)

### Judge room (15 December)

- **File:** [docs/e2e-results-room-ckb.json](docs/e2e-results-room-ckb.json)
- **Circles:** `c_oGAq-lPDb3ENWg` (normal) and `c_hqJyOCGyt3C_0A` (vanish)
- **Result:** three bot members on their own nodes plus the visitor's seat. The normal room settled 5 seconds after Pay. In the vanish room Budi never paid, and every share came back 23 seconds after Pay. The room is live at [/coba](https://aldgate-five.vercel.app/coba); a run on 17 December settled 3 seconds after Pay
- **Script:** [scripts/e2e-room.ts](scripts/e2e-room.ts)

### First full circle (15 December)

- **Files:** [docs/e2e-results-ckb-fixed.json](docs/e2e-results-ckb-fixed.json) and the earlier [docs/e2e-results-ckb.json](docs/e2e-results-ckb.json) (`c_7iS70ZLdiwINnA`)
- **Result:** round 1 came up short when a member did not pay, and every share came back. The retry and all three rounds settled
- **Script:** [scripts/e2e-round.ts](scripts/e2e-round.ts)

### The first spike (15 December)

- **File:** [docs/spike-results-ckb.json](docs/spike-results-ckb.json)
- **Result:** the three things Aldgate is built on, tested alone before any app existed: settle one hold, cancel one hold, settle two holds together
- **Script:** [scripts/spike.ts](scripts/spike.ts)
