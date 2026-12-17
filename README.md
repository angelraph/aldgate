# Aldgate

**Arisan tanpa pegang uang. Save together, nobody holds the pot.**

Aldgate is an arisan, a rotating savings circle, built on Fiber Network hold invoices. Every member's share is locked for the person whose turn it is. When the last share arrives, all of them settle at once. If anyone is missing when the window closes, every share goes back to the person who paid it. Nobody ever holds the pot: not the treasurer, and not us.

[**Live app (testnet)**](https://aldgate-five.vercel.app) Â· [**Mainnet app**](https://aldgate-mainnet.vercel.app) Â· [**Demo film (4:04)**](https://youtu.be/EFumJlVKK6k) Â· [Two minute judge room](https://aldgate-five.vercel.app/coba) Â· [Proof page](https://aldgate-five.vercel.app/bukti) Â· [Verify in your browser](https://aldgate-five.vercel.app/verifikasi) Â· [Submission](SUBMISSION.md) Â· [Proof log](PROOF.md) Â· [Internal review](AUDIT.md) Â· [Operations](OPERATIONS.md)

[![Watch the Aldgate demo film (4:04)](media/demo-thumbnail.jpg)](https://youtu.be/EFumJlVKK6k)

*Watch the 4:04 demo film on YouTube. Every payment in it is real and ran on Fiber nodes; the film's sources are in [video/](video/README.md).*

[![CI](https://github.com/angelraph/aldgate/actions/workflows/ci.yml/badge.svg)](https://github.com/angelraph/aldgate/actions/workflows/ci.yml)

Built by angelraph for **Show Me the Use Case: the Fiber Network Product Hackathon** (Nervos Community Catalyst, December 2026).

## What's new: 17 December 2026

**A whole circle settled on CKB mainnet with real CKB.** Circle `c_gra0Fsnrs2TFhw` on [aldgate-mainnet.vercel.app](https://aldgate-mainnet.vercel.app): three members, 2 CKB shares, three rounds settled, the rolling guarantee locked every round and released at the end, 67 chained events and 3 hub signatures. Its evidence file is [docs/e2e-results-mainnet-ckb.json](docs/e2e-results-mainnet-ckb.json), and the run found and fixed five mainnet only bugs (see [Build log](#build-log)).

**A full rehearsal with the mainnet settings passed.** Circle `c_NliRGAcQ6TvCBQ` on testnet: three brand new browser wallets, a monthly cadence with the longest collection window (12 days, so every hold sits close to Fiber's 14 day limit), three rounds settled and all three guarantees released. It found the bug that mattered most: a half opened channel could freeze every test top up. That is now fixed for good (the hub abandons any channel open still unfunded after six minutes).

**First visits are fast.** The Fiber engine is a 16 MB file. Our host served it at about 14 KB/s on some lines, so a first wallet start could take six minutes. The wallet now fetches the exact same file from the npm mirror, checks its SHA-256 before running it, and falls back to our own copy. A brand new wallet now starts about 17 seconds after the click on both sites.

**The build in numbers.** Read from the repository and the live servers on 17 December.

| | |
|---|---|
| Fiber nodes we run | 5: a testnet hub, three testnet bot members for the judge room, and a mainnet hub |
| Browser Fiber nodes | every member's wallet is a real Fiber node (fnn WASM) in the browser tab |
| Circles settled end to end | 1 on mainnet, 8 recorded scenario runs on testnet, plus the live judge room |
| Live testnet totals (proof page) | 14 rounds settled, 33 shares delivered, 8 shares refunded in full |
| Code | 13,916 lines of TypeScript in 105 files: web 6,717, coordinator 4,593, Fiber package 1,680, scripts 926 |
| Tests | 55, all passing: 29 in the Fiber package, 26 in the coordinator; CI on every push |
| App | 23 pages, Bahasa Indonesia and English, installable, phone alerts |
| Commits | 75, from 15 to 17 December 2026 |

## At a glance

| | |
|---|---|
| **Network** | CKB testnet and CKB mainnet over Fiber Network (fnn v0.10.1) |
| **Payment primitive** | Fiber hold invoices: a share is locked to one recipient and settles or comes back |
| **Who holds the money** | Nobody. Shares sit in Fiber channels on the way to the recipient; payers keep their own secrets |
| **Wallet** | A Fiber node in the browser tab (`@fiber-pay/sdk` 0.3.3, `@nervosnetwork/fiber-js` 0.10.1), unlocked by passkey or password. No seed phrase, no install |
| **Testnet site** | [aldgate-five.vercel.app](https://aldgate-five.vercel.app), with free test CKB in one tap |
| **Mainnet site** | [aldgate-mainnet.vercel.app](https://aldgate-mainnet.vercel.app), a small pilot with real CKB and no fee |
| **Server** | One small VPS: two coordinators (Fastify), two hubs, three bot nodes, Caddy for TLS and wss, backups every 30 minutes |
| **Proof** | Every run has a hash chained record and hub signatures you can check in your own browser at [/verifikasi](https://aldgate-five.vercel.app/verifikasi) |

## Contents

- [What's new: 17 December 2026](#whats-new-17-december-2026)
- [The idea in one minute](#the-idea-in-one-minute)
- [Live on CKB mainnet](#live-on-ckb-mainnet)
- [Why Aldgate](#why-aldgate)
- [Product tour](#product-tour)
- [How it works](#how-it-works)
- [Proven on testnet](#proven-on-testnet)
- [Architecture](#architecture)
- [The coordinator API](#the-coordinator-api)
- [Verification and security](#verification-and-security)
- [What is live and what is not](#what-is-live-and-what-is-not)
- [Revenue model](#revenue-model)
- [Build log](#build-log)
- [Quickstart](#quickstart)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Risks](#risks)
- [License](#license)

## The idea in one minute

Around a billion people save this way. It is called arisan in Indonesia, ajo or esusu in Nigeria, chama in Kenya, tanda in Mexico. Everyone pays the same share each round and one member takes the whole pot, until everyone has had a turn. It works because people trust each other, and it breaks in two well known ways:

1. The treasurer collects everyone's money and disappears.
2. Someone takes the pot early and then stops paying.

Most apps fix this by becoming the treasurer themselves, which only moves the risk to a company. Aldgate takes the money out of everyone's hands instead. A share is a Fiber hold invoice to the recipient's own node. It can only ever pay that one person, and only when the whole circle is in. If the round does not fill, Fiber returns every payment by itself. And once you have taken the pot, one share stays locked as a guarantee, so walking away no longer pays.

## Live on CKB mainnet

The mainnet circle ran on 17 December 2026 through [aldgate-mainnet.vercel.app](https://aldgate-mainnet.vercel.app). The treasurer used their own browser wallet; the other two members were browser wallets we drove with a script ([video/mnrun.mjs](video/mnrun.mjs)). Every member's node ran in a browser tab.

| | |
|---|---|
| Circle | `c_gra0Fsnrs2TFhw`, 3 members, 2 CKB per share, drawn order (kocok), payer held keys, rolling guarantee |
| Mainnet hub | node `034c5a22â€¦906c2c`, reachable at `wss://ws-mainnet.91-90-80-176.sslip.io` |
| Member channels with the hub (funding transactions, all committed on 17 Dec) | [0x1eb2â€¦5c19](https://explorer.nervos.org/transaction/0x1eb2b1d29d66481833193a786810d302841939e179d0723706ff823551bf5c19) (block 21,280,305) Â· [0x329dâ€¦361c](https://explorer.nervos.org/transaction/0x329d12a0aa65545e0158fa34b7fc716400e17f08229b904f665b03875e72361c) (block 21,280,319) Â· [0x4522â€¦41a0](https://explorer.nervos.org/transaction/0x452268a437473fa65e85e0872260a2a684896484a8e8c93fc6180829829541a0) (block 21,280,395) |
| Round 1 | opened 08:04 UTC, settled 08:38 UTC. It stayed open while we fixed mainnet only bugs; 5 share attempts failed and were retried, none was lost |
| Round 2 | opened 08:39 UTC, settled 08:46 UTC |
| Round 3 | opened 08:48 UTC, settled 08:55 UTC |
| Settled payment hashes, round 1 | `0x924a1aa0â€¦aa902b`, `0x3014f964â€¦5e1601` |
| Record | 67 events, hash chained from 64 zeros to `2978a908â€¦dc86`; 3 hub signatures; seed commitment `0x96856c4bâ€¦5617b0` revealed and checked |
| Evidence | [docs/e2e-results-mainnet-ckb.json](docs/e2e-results-mainnet-ckb.json), also shown on [/bukti](https://aldgate-mainnet.vercel.app/bukti) |

How to check it yourself, without trusting us: recompute every event hash as `sha256(circleId|seq|type|canonical(payload)|at|prevHash)`, check that `sha256(seed)` equals the seed commitment and rerun every draw, verify each hub signature (Ed25519 over `aldgate-attest-v1|round|attempt|recipient|sorted hashes|at`), and check that `sha256(preimage)` is the payment hash for every settled share. The [/verifikasi](https://aldgate-five.vercel.app/verifikasi) page does all of this in your browser.

## Why Aldgate

The failure is common and expensive. In 2025 alone there were police reports for arisan fraud of about Rp6 billion with around 350 victims in Malang, close to Rp30 billion and about 130 victims around a Jakarta influencer, and Rp5 billion in Kediri. OJK warned the public about illegal online arisan in May 2025. Sources are listed in [SUBMISSION.md](SUBMISSION.md).

| | Cash and envelopes | Transfer to the treasurer | Bank arisan pocket | Aldgate |
|---|---|---|---|---|
| Who holds the pot | the treasurer | the treasurer | the bank and the organiser | **nobody** |
| A round that does not fill | someone chases the money | someone chases the money | the organiser decides | **every share comes back by itself** |
| Someone who took the pot early stops paying | the circle absorbs it | the circle absorbs it | the circle absorbs it | **their locked guarantee covers the share** |
| Who can check the order and the history | whoever kept the book | whoever kept the book | the bank | **every member, in their own browser** |
| Members on another bank or abroad | no | awkward | one bank only | **a link and a fingerprint** |

## Product tour

| | |
|---|---|
| ![Landing](media/landing.png) **Landing.** The calculator shows what you receive and what the treasurer holds: Rp0. | ![Judge room](media/judge-room.png) **Judge room.** Three bot members on real testnet nodes; press Pay and the round settles in seconds, or watch one member vanish and every share come back. |
| ![Wallet](media/wallet.png) **Wallet.** A real Fiber node in the tab, opened with a passkey or password; one tap tops it up with test CKB. | ![Proof](media/proof.png) **Proof.** Live totals from our nodes and every recorded run with its payment hashes, testnet and mainnet. |
| ![How it works](media/how-it-works.png) **How it works.** A replay of a real testnet circle, attempt by attempt. | ![Verify](media/verify.png) **Verify.** Re-checks the record chain, the draw and every hub signature; the cheat button shows a tampered record failing. |
| ![Create a circle](media/create.png) **Create.** Name, share, members, cadence, first meeting and the collection window. | ![Security](media/security.png) **Security.** What protects whom, what is live, and what is not. |
| ![Mainnet](media/landing-mainnet.png) **Mainnet build.** The same app with real CKB, no fee, and a network switch in the banner. | ![Phone](media/mobile.png) **On a phone.** Installable, Bahasa Indonesia first, with English. |

## How it works

### 1. A share is a hold invoice

When a round opens, the recipient's node issues one hold invoice per payer. A hold invoice can be paid, and the money then sits locked in the Fiber channels between payer and recipient. Nothing moves to the recipient until someone reveals the secret behind the invoice's payment hash. If nobody does before the invoice expires, or the recipient cancels it, Fiber returns the payment to the payer.

### 2. Payer held keys and the hub witness

Each payer's node makes its own secret and sends only the hash. So the recipient cannot take a share early, and neither can the coordinator. When every share is locked, the Fiber hub that forwards them signs a statement listing the payment hashes it sees held. Each payer's node checks that signature before it reveals its secret, so no payer releases money into a round that is not complete. Then the recipient settles every share together and the pot lands in one go.

### 3. Settle together or refund together

If the collection window closes with anyone missing, the recipient's node cancels every hold and each payment returns to its sender within seconds. The round can be retried as a new attempt. On testnet the first full circle did exactly that: round 1 came up short, every share came back, and the retry settled.

### 4. Rolling guarantee (jaminan bergulir)

After you receive the pot, you keep one share locked as a hold invoice towards the next recipient. If you skip a later round, that guarantee pays your share, so the pot is still whole. When the circle ends, every guarantee is released. This answers "someone took the money early and vanished".

### 5. Sealed bid arisan (lelang)

Members bid a discount to receive the pot earlier. Bids are sealed with commit and reveal, the highest bid wins, and the discount comes off every other member's invoice for that round.

### 6. A draw anyone can check (kocok)

The treasurer's seed is committed as a hash when the circle is created. Each draw mixes that seed with entropy from every member's join, and the seed is revealed at the end. Anyone can rerun every draw.

### 7. A record you can check

Every action is an event in a hash chain that starts from 64 zeros. Changing any event breaks every hash after it. Members, judges and anyone else can re-check the chain, the draw and the hub signatures in their browser.

### 8. The wallet is a Fiber node in the browser

`/dompet` runs fnn compiled to WASM inside the tab, with a passkey (or a password where passkeys are not available). It connects to our hub over wss. On testnet one button funds a new wallet: a faucet sends the on chain reserve a channel needs, the hub opens a channel, and 200 test CKB arrive over Fiber in about two minutes. New wallets take turns opening channels, so many people at once never collide on the hub's coins.

### 9. Receive while away

The recipient does not have to stay online. Shares wait, locked, for up to 13 days (a day under Fiber's 14 day limit), and the pot settles the moment the recipient opens Aldgate again. If they never come back, the invoices expire and Fiber refunds every payer.

### 10. A real arisan schedule

The treasurer picks weekly or monthly and the first meeting. Each round opens by itself one collection window (up to 12 days) before its meeting, so the window closes as people meet. Members get phone alerts to pay, six hour reminders, and news when a pot pays out or is refunded, in the language they picked.

## Proven on testnet

All of these ran on real Fiber nodes (fnn v0.10.1) on CKB testnet. The full records are in [docs/](docs/) and in [PROOF.md](PROOF.md).

| Run | Circle | What it proved |
|---|---|---|
| First full circle | [docs/e2e-results-ckb-fixed.json](docs/e2e-results-ckb-fixed.json) | Round 1 came up short and every share came back; the retry and all three rounds settled |
| Guarantee and hub witness | `c_NDX-hpkmum8Juw` | A member skipped round 2 and their guarantee covered it; 62 events, 3 valid hub signatures |
| Bidding arisan | `c_0yV7cSgyhRlkhQ` | Budi bid 1 CKB and won round 1, so the other two paid 4.5 instead of 5 |
| Just in time inbound | `c_Hqo9NxHVnRrE3g` | Ani could receive only 9.70 CKB of a 10 CKB pot; the hub opened a channel in 101 s and the round settled |
| Judge room | `c_oGAq-lPDb3ENWg`, `c_hqJyOCGyt3C_0A` | Settled 5 s after Pay; with Budi vanished, every share came back 23 s after Pay |
| Three browser wallets | `c_pqVmO5B7m8P-rA` (15 Dec) | Three people's wallets in three browser tabs, no bots; the recipient's browser settled the pot by itself |
| A whole circle from the browser | `c_NNIM8F4jOy5dlA` (17 Dec) | Three new wallets, three rounds settled in 203, 151 and 62 s from open, guarantees locked and released, 66 events |
| Rehearsal with mainnet settings | `c_NliRGAcQ6TvCBQ` (17 Dec) | Monthly, 12 day window, three fresh wallets, three rounds settled, three guarantees released |

## Architecture

```
  Each member's browser                          Aldgate server
 +--------------------------+                  +-------------------------------+
 |  Aldgate web app         |   HTTPS          |  Coordinator (Fastify)        |
 |  (Next.js)               | ---------------> |  schedule, hash chained       |
 |                          |  circles, rounds |  record, alerts, judge room   |
 |  Fiber node (WASM)       |  hashes, alerts  |  never holds money or keys    |
 |  keys behind a passkey   |                  +---------------+---------------+
 |  member agent            |                                  | RPC: watch holds,
 +------------+-------------+                                  | sign attestations
              |                                                v
              |        wss: channels and payments      +---------------+
              +--------------------------------------> |  Fiber hub    |
                                                       |  (fnn)        |
                                                       |  routes only  |
                                                       +-------+-------+
                                                               |
                                                    channels on chain
                                                               v
                                                            [ CKB ]
```

- **The web app** (`apps/web`) has the landing and information pages, the wallet, circle and treasurer screens, the judge room and the verifier. It is built twice: once for testnet and once for mainnet (`NEXT_PUBLIC_CHAIN`).
- **The member agent** (`packages/fiber`) runs inside each browser node. It answers invoice requests, pays, reveals its secret only after it checks the hub's signature, and settles when it is the recipient.
- **The coordinator** (`apps/coordinator`) keeps circles, schedules and the hash chained record, collects hub signatures, sends phone alerts and runs the judge room. It never holds money, and it never holds a secret it could use alone.
- **The hub** is a plain fnn node. It forwards payments, gives new members a last hop hint so they can be paid before the network's route finder knows their channel, and on testnet opens channels for new wallets.

## The coordinator API

Public on [91-90-80-176.sslip.io](https://91-90-80-176.sslip.io/health) (testnet) and [mainnet.91-90-80-176.sslip.io](https://mainnet.91-90-80-176.sslip.io/health) (mainnet). The full list is on the [developer page](https://aldgate-five.vercel.app/developer).

| Area | Routes |
|---|---|
| Network | `GET /health`, `GET /network` (chain, currency, hub address), `GET /stats`, `GET /attestor` |
| Circles | `POST /circles`, `GET /invites/:code`, `POST /invites/:code/join`, `GET /circles/:id`, `GET /circles/:id/ledger`, `GET /circles/:id/evidence`, `GET /circles/:id/attestation` |
| Rounds | `POST /circle/start`, `POST /round/open`, `POST /round/cancel`, `POST /round/release`, `GET /round/mine`, `POST /contributions/:id/hash`, `/invoice`, `/payer-status`, `/receiver-status`, `/preimage` |
| Guarantees and bids | `GET /guarantees/mine`, `POST /guarantees/:id/invoice`, `POST /bids/commit`, `/bids/reveal`, `/bids/close`, `/bids/finish` |
| Wallets | `POST /testnet/topup`, `POST /hub/open-slot`, `POST /route/hints`, `POST /spends` |
| People | `GET /me`, `GET /rapor/:pubkey`, `POST /push/subscribe`, `POST /push/remind/:memberId`, `POST /survey` |
| Judge room | `POST /demo/rooms`, `GET /demo/rooms/:id`, `POST /demo/rooms/:id/pay` |

## Verification and security

- **Nobody can redirect a share.** The invoice is bound to the recipient's node key, and the hub reports exactly which hashes it sees held.
- **The coordinator cannot settle anything alone.** The payers hold the secrets, and each payer checks the hub's signature before revealing.
- **Keys stay on the device.** The browser node's keys open with a passkey or password and never leave the browser.
- **The engine file is pinned.** The wallet runs the Fiber engine only if its SHA-256 matches the exact fiber-js 0.10.1 build.
- **Mainnet money only sits in members' wallets.** Channels close back to an address the owner types in.
- **Holds respect Fiber's limits.** Holds end at least a day under the 14 day TLC limit, and the collection window is capped at 12 days.
- **The record is public and checkable.** See [/verifikasi](https://aldgate-five.vercel.app/verifikasi).

Our own review, with what we tested, what we found and what is still open, is in [AUDIT.md](AUDIT.md).

## What is live and what is not

We would rather you hear this from us.

| Part | Status |
|---|---|
| Hold invoice circle: settle together, refund together, retries | **Live** on testnet and mainnet |
| Payer held keys with the signed hub witness | **Live** |
| Rolling guarantee | **Live**, proven on testnet and mainnet |
| Sealed bid arisan, just in time inbound | **Live** on testnet |
| Browser wallets that pay and receive, one tap test top up | **Live** |
| Schedules, phone alerts, installable app | **Live** |
| Platform fee | Built and tested on testnet; **off during the pilot** on both networks |
| Shares in RUSD | **Waiting.** The RUSD faucet broke on 4 December; switching is one setting (`ASSET=rusd`) |
| Our own LSP for offline recipients | **Not built.** Fiber's hosted LSP exists only in the v0.11 release candidate; recipients settle when they return instead |
| Rupiah cash in and out | **A labelled mock.** It needs a licensed partner |
| Phone OTP, disputes, a cooperative legal wrapper | **Not built** |

## Revenue model

A flat Rp1,000 per payer per round, paid as its own tiny Fiber hold that settles only if the round settles. For 10 people at Rp500,000 that is Rp9,000 a round, about 0.2% of the pot, and nothing on a refunded round. Fiber is what makes a fee that small possible. During the pilot everything is free and the fee is switched off on both networks; it will be announced before it applies.

## Build log

| When (2026) | What |
|---|---|
| 15 Dec, early | Shared Fiber package (hold invoices, round state machine, kocok draw), coordinator, member agent, first full circle on testnet |
| 15 Dec, morning | Payer held keys with the signed hub witness, rolling guarantee, sealed bid lelang, platform fee, evidence files and Rapor; lelang and just in time inbound run on testnet; judge room on real nodes |
| 15 Dec, afternoon | Fiber node in the browser with passkey unlock; one switch for testnet or mainnet; the server with wss to the hub; members pay and receive from their own browser node; one tap top up; hop hints for brand new members |
| 15 Dec, evening | Schedules, phone alerts and reminders, both languages server rendered, the mainnet site |
| 17 Dec, night | A whole circle run from three browser wallets; wallet reconnect and top up fixes found by it |
| 17 Dec, morning | Five mainnet only bugs found by the mainnet circle and fixed: the browser node wrote testnet contracts, the hub's channel minimum, invite links pointing at testnet, the invoice currency, holds too close to the 14 day limit. Then the mainnet circle settled |
| 17 Dec, midday | Slow first wallet start, two tab warning, hub channel opens take turns |
| 17 Dec, evening | Rehearsal with mainnet settings passed; stuck half open channels are abandoned automatically; site text audited on both networks; the Fiber engine loads from the npm mirror with a fingerprint check |

Every commit is in the [history](https://github.com/angelraph/aldgate/commits/main).

## Quickstart

You need Node 22, pnpm and, for the full flow, four funded Fiber testnet nodes.

```bash
pnpm install
pnpm -r test                                   # 55 tests

# Fiber nodes: a hub and three members, each in its own terminal
bash scripts/node.sh hub
bash scripts/node.sh ani    # and budi, citra

# The coordinator, against your hub
cd apps/coordinator
COORDINATOR_SECRET=change-me HUB_RPC_URL=http://127.0.0.1:8227 ASSET=ckb pnpm start

# The web app, against your coordinator
cd apps/web
NEXT_PUBLIC_API_URL=http://127.0.0.1:8787 pnpm dev
```

Run any testnet scenario, for example `npx tsx scripts/e2e-upgrades.ts`. To build a server from scratch use [infra/server/setup.sh](infra/server/setup.sh); [OPERATIONS.md](OPERATIONS.md) covers deploys, the mainnet stack and what to watch.

## Repository layout

```
apps/web            Next.js site: landing, wallet, circles, treasurer, judge room, verifier (23 pages)
apps/coordinator    Fastify coordinator: circles, schedule, hash chained record, hub witness,
                    guarantees, bids, fees, alerts, top up, hub queue, judge room
packages/fiber      Shared Fiber code: units, hold invoices, round state machine, draw, member agent
scripts             Testnet scenarios (full round, lelang, just in time, upgrades, judge room) and node setup
docs                Evidence and results of every recorded run, testnet and mainnet
infra               Server setup and deploy, mainnet stack, withdraw script
media               Screenshots used in this README
video               Demo film sources (Remotion), narration, and the browser test harness
```

## Documentation

| File | What is in it |
|---|---|
| [SUBMISSION.md](SUBMISSION.md) | Our hackathon answers: problem, market, competition, Fiber design, roadmap, risks, with sources |
| [PROOF.md](PROOF.md) | Every recorded run, what it proves, and how to check each one yourself |
| [AUDIT.md](AUDIT.md) | Our internal review: threat model, tests, bugs found and fixed, open issues |
| [OPERATIONS.md](OPERATIONS.md) | The server, deploys, the two networks, the hub sweeper, the test faucet, health checks |
| [AGENTS.md](AGENTS.md) | Notes for people and coding agents working in this repository |
| [video/README.md](video/README.md) | How the demo film and the browser tests are made |

## Risks

- **A lost device is a lost wallet** unless the member closes their channel to their own address first.
- **One hub.** Today every payment routes through our hub. It only forwards and cannot take money, but if it is down, rounds wait.
- **Holds are capped near 14 days** by Fiber, so a collection window is at most 12 days.
- **Regulation.** Collecting money from the public can fall under OJK rules. Aldgate never holds or pools money, which is the main thing that keeps it out of deposit taking, but we will take Indonesian legal advice before going past the pilot.
- **Mainnet is a small pilot.** Use small amounts you can afford to lose.

## License

[MIT](LICENSE)
