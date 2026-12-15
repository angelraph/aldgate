# Aldgate

[![CI](https://github.com/angelraph/aldgate/actions/workflows/ci.yml/badge.svg)](https://github.com/angelraph/aldgate/actions/workflows/ci.yml)

**Arisan tanpa pegang uang.** Save together. Nobody holds the pot.

Aldgate is an arisan (a rotating savings circle) that runs on Fiber Network hold invoices. Every member's share is locked for the person whose turn it is. When the last share arrives, all of them settle at once. If anyone is missing when the window closes, every share goes back to the person who paid it. Nobody, not the treasurer and not us, ever holds the pot.

Live site: https://aldgate-five.vercel.app

## Why this matters

Around a billion people save this way. It is called arisan in Indonesia, ajo or esusu in Nigeria, chama in Kenya, tanda in Mexico. It works because people trust each other, and it breaks in two well known ways:

1. The treasurer collects everyone's money and disappears.
2. Someone takes the pot early and then stops paying.

Most apps fix this by becoming the treasurer themselves, which just moves the risk to a company. Aldgate takes the money out of everyone's hands instead. A share on Aldgate is a Fiber hold invoice to the recipient's own node. It can only ever pay that one person, and only when the whole circle is in.

## How a round works

1. The round opens and the recipient's node creates one hold invoice per member. Each member's node makes its own secret and sends only its hash, so nobody else can unlock that share.
2. Members pay. Their money is now locked in Fiber channels on the way to the recipient. It is not with us and not with the recipient yet.
3. When every share is locked, the hub that forwards them signs a statement saying so, and each payer's node checks that statement before it reveals its secret.
4. The recipient settles all the shares together. The pot lands in one go.
5. If the window closes with anyone missing, the recipient's node cancels every hold and Fiber returns each payment to its sender within seconds.

Everything is written to a hash chained record for the circle, so anyone can check the history and the draw.

## What else is in it

**Jaminan bergulir (rolling guarantee).** Once you have received the pot, you keep one share locked as a guarantee for the next recipient. If you skip a later round, that guarantee covers your share, so the pot is still whole. This is the answer to "someone took the money early and vanished".

**Arisan lelang (bidding).** In a bidding arisan, members bid a discount to get the pot earlier. Bids are sealed with commit and reveal, the highest bid wins, and the discount comes off every other member's share. In our first design each bid was its own hold, but one hold cannot pay the whole circle, so we moved to sealed bids with the discount applied to the payers' invoices.

**Just in time inbound.** If the recipient's channels cannot receive the whole pot, the hub opens a new channel to them before collection starts.

**Platform fee as its own payment.** Aldgate earns Rp1.000 per member per round, paid as a separate tiny Fiber hold that settles only if the round settles. Fiber makes a fee that small possible.

**Rapor.** A member's on time record across circles, built from the circles' own records. It answers the real question people ask before joining a circle: can I trust these people?

**A Fiber node in your browser.** The /dompet page runs a real Fiber testnet node inside the browser tab, opened with a passkey, so there is no seed phrase to write down.

## Proven on CKB testnet

All of these ran on real Fiber nodes (fnn v0.10.1) on CKB testnet. The full records are in `docs/` and three of them can be checked in the browser at /verifikasi.

**First full circle** (`docs/e2e-results-ckb-fixed.json`). Round 1 was cancelled when a member did not pay and every share came back. The retry and all three rounds settled.

**Guarantee and hub witness** (`c_NDX-hpkmum8Juw`). A member skipped round 2 and their guarantee covered it. 62 events, 3 valid hub signatures.

**Bidding arisan** (`c_0yV7cSgyhRlkhQ`). Budi bid 1 CKB and won round 1, so the other two paid 4.5 instead of 5. 56 events, chain verified.

**Just in time inbound** (`c_Hqo9NxHVnRrE3g`). Ani could only receive 9.70 CKB against a 10 CKB pot. The hub opened a channel in 101 seconds and the round settled.

**Judge room** (`c_oGAq-lPDb3ENWg` and `c_hqJyOCGyt3C_0A`). Everyone paid and it settled 5 seconds after Pay. In the second run Budi vanished and every share came back 23 seconds after Pay.

## Try it

**Two minutes:** open https://aldgate-five.vercel.app/coba and play both judge room runs. They are real testnet recordings with real circle IDs.

**Check the proof yourself:** https://aldgate-five.vercel.app/verifikasi re-checks the record chain, the draw seed and every hub signature in your browser. Press the cheat button to see a tampered record fail.

**Run a Fiber node in your browser:** https://aldgate-five.vercel.app/dompet

## What is live and what is not

We would rather you hear this from us.

Live on testnet: the hold invoice circle with refunds and retries, payer held keys with the signed hub witness, the rolling guarantee, bidding, just in time inbound and the platform fee.

**Browser node with passkey.** Live. It starts, connects to testnet peers and can open a channel once funded from the faucet. We have not yet paid a circle share from it end to end.

**Hosted coordinator.** Not online. We could not find free hosting that fits four Fiber nodes, so the site replays recorded testnet runs and live runs happen on our own machine. `infra/server/setup.sh` sets up a VPS in one go.

**Shares in RUSD.** Waiting. The RUSD faucet has been broken since 4 December and our mint on Stable++ is queued. Switching Aldgate to RUSD is one setting (`ASSET=rusd`) and uses the same code.

**Our own LSP for offline recipients.** Not built yet. Today the recipient's node must be online to settle.

**Cash in and cash out.** A labelled mock.

## Run it yourself

You need Node 22, pnpm and four funded Fiber testnet nodes.

```
pnpm install
bash scripts/node.sh hub      # and ani, budi, citra in their own terminals
cd apps/coordinator
COORDINATOR_SECRET=change-me HUB_RPC_URL=http://127.0.0.1:8227 ASSET=ckb pnpm start
```

Then run any of the testnet scenarios, for example `npx tsx scripts/e2e-upgrades.ts`, and point the site at your coordinator with `NEXT_PUBLIC_API_URL`.

Tests: `pnpm -r test`.

## Layout

`apps/web` is the site (Next.js). `apps/coordinator` is the coordinator (Fastify, Drizzle, Postgres or PGlite) with the record chain, hub witness, guarantees, bidding, fees and the judge room. `packages/fiber` is the shared Fiber code, including the member agent that every node runs. `scripts` has the testnet runs, `docs` has their results, and `infra` has the server setup.

## Built for

Show Me the Use Case: Fiber Network Product Hackathon, December 2026. Built by angelraph.
