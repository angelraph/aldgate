# Aldgate: internal review

This is our own review, written by the team that built Aldgate. It is **not** an independent audit. It records what Aldgate protects, what it trusts, how we tested it, every serious bug we found while running it for real, and what is still open. As of 17 December 2026.

## What Aldgate promises

1. **A share can only pay the round's recipient.** Not the treasurer, not Aldgate, not another member.
2. **Shares settle together or come back together.** A round never pays out with a share missing, and an unfilled round refunds every payer.
3. **A member who took the pot early cannot simply walk away.** Their locked guarantee covers the next share they skip.
4. **The order and the history can be checked by anyone,** without trusting the coordinator.

## Who can do what

| Party | What they hold | What they can do | What they cannot do |
|---|---|---|---|
| Payer | their own wallet keys and the secret for their share | pay, and reveal their secret once the hub confirms every share is held | get their share back after revealing; it then belongs to the recipient |
| Recipient | their own wallet keys | issue invoices for the round, settle once secrets arrive, cancel | settle a share early: they do not have the secret |
| Treasurer | nothing beyond their own wallet | start the circle, open rounds, remind members | touch any share |
| Coordinator (our server) | the schedule and the record; never money, and never a secret it could use alone | ask nodes to act, refuse invalid invoices, write the record | settle or redirect a share; payers check the hub's signature themselves before revealing |
| Hub (our Fiber node) | channel liquidity it forwards | route payments, sign what it sees held | take a forwarded share: hold invoices only release to the payment hash's owner |

## Main defences, and the test that covers each

| Defence | Where it is tested |
|---|---|
| An invoice must pay the right node and the right amount | `service.test.ts`: rejects an invoice that pays someone else, or the wrong amount |
| Only the recipient can create invoices or receive secrets | `service.test.ts`: only the recipient can create invoices or get preimages |
| The coordinator never sees a key before every share is locked | `upgrades.test.ts`: payer held keys |
| A round is complete only when the hub holds every share, and its attestation verifies | `upgrades.test.ts`: hub witness |
| Settle only at N of N; never settle an incomplete round | `round.test.ts`, `service.test.ts` |
| A hold that lands during a cancel is still refunded, never settled | `round.test.ts`: short round |
| No cancel once settling started | `round.test.ts`, `service.test.ts` |
| Holds stay at least a day under Fiber's 14 day TLC limit; windows that are too long are refused | `hold.test.ts` |
| The guarantee must be locked before taking the pot, and covers a skip | `upgrades.test.ts`: jaminan bergulir |
| The draw is deterministic and verifies against the commitment | `kocok.test.ts`, `service.test.ts` |
| A tampered record is detected | `service.test.ts`: detects a tampered ledger |
| A member never underpays when converting from Rupiah | `units.test.ts` |

55 tests in total, all passing, run in CI on every push. The end to end runs in [PROOF.md](PROOF.md) cover what unit tests cannot: real nodes, real channels and real timing.

## Bugs we found by running it for real

Each of these was found in a live run, fixed, deployed, and checked again.

| Found | Bug | Effect | Fix |
|---|---|---|---|
| 15 Dec | A brand new channel is not yet known to the network's router | the first payment to a new member failed | the hub gives the payer a last hop hint for its channel to the payee |
| 15 Dec | A browser node cannot accept a channel without on chain CKB for its reserve | the hub's channel to a new wallet failed | the testnet top up sends the reserve on chain first |
| 17 Dec | The WASM node panicked when it dialed the hub a second time | the wallet crashed after a reconnect | dial once, and after a drop let the node reconnect by itself first |
| 17 Dec | The browser SDK wrote testnet contract addresses on every network | a mainnet browser node could never open a channel | the mainnet wallet sets the mainnet Fiber contracts |
| 17 Dec | fnn's default minimum channel size was above what a mainnet wallet's channel reaches after its reserve | the mainnet hub refused members' channels | the mainnet hub accepts channels from 40 CKB and adds its own side |
| 17 Dec | The invite link always used the testnet site | mainnet invites sent people to testnet | the link follows the circle's network |
| 17 Dec | The shared package read the network from `process.env`, which Next does not inline there | mainnet members issued invoices in the testnet currency | the network is passed in from the site |
| 17 Dec | Holds and guarantees could land too close to Fiber's 14 day limit | some guarantees failed to send | holds end a day under the limit; a failed guarantee is cancelled and reissued |
| 17 Dec | A second press while a channel was opening could lock a second deposit | double deposit | the button hides while a channel opens |
| 17 Dec | Several wallets opening channels at once fought over the hub's single coin | top ups failed under load | channel opens take turns through a queue |
| 17 Dec | A channel left half open (a closed tab) kept the hub's coin reserved forever | every later test top up failed | the coordinator abandons opens still unfunded after six minutes; nothing had moved on chain |
| 17 Dec | Our host served the 16 MB Fiber engine at about 14 KB/s on some lines | a first wallet start could take six minutes | load the identical file from the npm mirror after a SHA-256 check, falling back to our copy |

## Open issues and limits

- **Single hub.** Every payment routes through one hub. It cannot take funds, but if it is down, rounds wait. A second hub, or public routing, is the next step.
- **Lost device.** Wallet keys live in the browser. A member who loses the device before closing their channel loses that wallet. Export and recovery are not built.
- **Offline recipient.** Shares wait up to 13 days for the recipient to come back. Fiber's LSP, which would remove this, is only in the v0.11 release candidate.
- **Coordinator availability.** If the coordinator is down, no round can open or move on. It cannot steal, but it can stall; holds then expire and refund.
- **Mirror dependency.** The wallet prefers the jsDelivr copy of the Fiber engine. If that copy were ever changed, the fingerprint check refuses it and the site's own copy runs.
- **Not built:** phone OTP, disputes, a cooperative legal wrapper, and rupiah in and out (a labelled mock).
- **Regulation.** Indonesian legal advice is needed before going past the pilot.

## Reporting a problem

Open an issue on this repository. Please do not post anything that would let someone take a member's funds; describe it privately to the maintainer first.
