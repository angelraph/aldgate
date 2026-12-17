# Aldgate

[![CI](https://github.com/angelraph/aldgate/actions/workflows/ci.yml/badge.svg)](https://github.com/angelraph/aldgate/actions/workflows/ci.yml)

**Arisan tanpa pegang uang.** Save together. Nobody holds the pot.

Aldgate is an arisan (a rotating savings circle) that runs on Fiber Network hold invoices. Every member's share is locked for the person whose turn it is. When the last share arrives, all of them settle at once. If anyone is missing when the window closes, every share goes back to the person who paid it. Nobody, not the treasurer and not us, ever holds the pot.

Live site: https://aldgate-five.vercel.app (testnet, free test CKB)
Mainnet site: https://aldgate-mainnet.vercel.app (real CKB, small amounts, your own wallet)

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

**A Fiber node in your browser.** The /dompet page runs a real Fiber node inside the browser tab, opened with a passkey (or a local password where passkeys are not supported), so there is no seed phrase to write down. On testnet one button fills a new wallet: Aldgate sends it the on chain reserve a channel needs, the hub opens a channel, and 200 test CKB arrive over Fiber in about two minutes. No captcha, no faucet queue.

**Pay with one tap, receive while away.** On the circle page a member pays their share from the browser wallet with one button. The recipient does not have to stay online: shares wait, locked, for up to 13 days, and the pot settles the moment the recipient opens Aldgate again.

**Phone alerts.** Members who turn on alerts are told when it is time to pay, when their pot is ready, and when a round pays out or is refunded. Six hours before a window closes, anyone who has not paid gets a reminder, and the treasurer's Remind button reaches the member's phone as well as WhatsApp. Alerts come in the language the member picked on the site.

**A real schedule.** The treasurer picks weekly or monthly and the first meeting date. Each round then opens by itself one collection window before its meeting, so the window closes as people meet, the way arisan already works.

**Installable app.** Aldgate installs to a phone's home screen and opens without signal to a page that explains locked money stays safe.

**Honest about missed payments.** When a member skips a round and their guarantee covers it, the circle page says who it was and that the recipient still got the full pot, and it shows on their Rapor.

**Works for new members at once.** A channel that opened a minute ago is not yet known to the network's route finder. The hub tells each paying wallet the last hop to the recipient, so a brand new member can be paid straight away.

## Proven on CKB testnet

All of these ran on real Fiber nodes (fnn v0.10.1) on CKB testnet. The full records are in `docs/` and three of them can be checked in the browser at /verifikasi.

**First full circle** (`docs/e2e-results-ckb-fixed.json`). Round 1 was cancelled when a member did not pay and every share came back. The retry and all three rounds settled.

**Guarantee and hub witness** (`c_NDX-hpkmum8Juw`). A member skipped round 2 and their guarantee covered it. 62 events, 3 valid hub signatures.

**Bidding arisan** (`c_0yV7cSgyhRlkhQ`). Budi bid 1 CKB and won round 1, so the other two paid 4.5 instead of 5. 56 events, chain verified.

**Just in time inbound** (`c_Hqo9NxHVnRrE3g`). Ani could only receive 9.70 CKB against a 10 CKB pot. The hub opened a channel in 101 seconds and the round settled.

**Judge room** (`c_oGAq-lPDb3ENWg` and `c_hqJyOCGyt3C_0A`). Everyone paid and it settled 5 seconds after Pay. In the second run Budi vanished and every share came back 23 seconds after Pay.

**Three real browser wallets, no bots** (`c_pqVmO5B7m8P-rA`, 15 December). Three people's wallets ran as Fiber nodes in three browser tabs, each funded by the one tap top up. They created and joined the circle through the site, two paid from their browsers, and the recipient's browser settled the pot by itself (200 to 206.06 CKB). The recipient then locked their guarantee for round 2 from the same browser.

**A whole circle from three browser wallets** (`c_NNIM8F4jOy5dlA`, 17 December, `docs/e2e-results-browser-ckb.json`). Three new wallets, two on the live site and one local, each funded by the test top up. All three rounds ran from the site with one tap per payment and settled in 203, 151 and 62 seconds from open, including the clicks. The rolling guarantee was locked each round and all of it was released at the end. 66 events and 3 hub signatures.

## Try it

**Two minutes:** open https://aldgate-five.vercel.app/coba and play both judge room runs. They are real testnet recordings with real circle IDs.

**Check the proof yourself:** https://aldgate-five.vercel.app/verifikasi re-checks the record chain, the draw seed and every hub signature in your browser. Press the cheat button to see a tampered record fail.

**Run a Fiber node in your browser:** https://aldgate-five.vercel.app/dompet

## What is live and what is not

We would rather you hear this from us.

Live on testnet: the hold invoice circle with refunds and retries, payer held keys with the signed hub witness, the rolling guarantee, bidding, just in time inbound, the platform fee, browser wallets that pay and receive, the one tap top up, schedules, phone alerts and the installable app.

**Hosted coordinator.** Live. A small VPS runs four testnet Fiber nodes and the coordinator at https://91-90-80-176.sslip.io, with backups every 30 minutes and an uptime check. `infra/server/setup.sh` builds the same server from scratch, and `infra/server/deploy.sh` updates it.

**Mainnet.** The code is ready and a mainnet hub and coordinator run beside the testnet ones (https://mainnet.91-90-80-176.sslip.io). The mainnet site, https://aldgate-mainnet.vercel.app, is the same app built for mainnet: amounts in CKB, no platform fee, and a Testnet and Mainnet switch in the menu. Mainnet money only ever sits in the member's own browser wallet and in channels that close back to an address the owner types in. We have not run a paid mainnet round yet; it needs the hub funded first.

**Shares in RUSD.** Waiting. The RUSD faucet has been broken since 4 December and our mint on Stable++ is queued. Switching Aldgate to RUSD is one setting (`ASSET=rusd`) and uses the same code.

**Our own LSP for offline recipients.** Not built. Fiber's hosted LSP only exists in the v0.11 release candidate and its API is still changing, so we did not put it under real money. Instead the recipient settles on return: shares wait locked for up to 13 days, an alert tells them the pot is ready, and their wallet settles as soon as they open Aldgate. If they never come back, the invoices expire and Fiber refunds every payer.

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
