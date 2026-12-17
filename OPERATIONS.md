# Aldgate: operations

How the live Aldgate is run: what is on the server, how it is deployed, and what to watch. Secrets never live in this repository; they are in environment files on the server.

## What runs where

| Piece | Where | Notes |
|---|---|---|
| Testnet site | Vercel, [aldgate-five.vercel.app](https://aldgate-five.vercel.app) | `apps/web` built with the default chain (testnet) |
| Mainnet site | Vercel, [aldgate-mainnet.vercel.app](https://aldgate-mainnet.vercel.app) | the same `apps/web` built with `NEXT_PUBLIC_CHAIN=mainnet` |
| Testnet coordinator | VPS, `aldgate-coordinator`, public at `https://91-90-80-176.sslip.io` | Fastify on port 8787, Postgres compatible store, the faucet, the hub queue and sweeper, the judge room |
| Mainnet coordinator | VPS, `aldgate-mainnet-coordinator`, public at `https://mainnet.91-90-80-176.sslip.io` | port 8788; platform fees and just in time inbound are off |
| Testnet hub | VPS, `aldgate-node@hub` (fnn), wss at `ws.91-90-80-176.sslip.io` | RPC on 127.0.0.1 only |
| Judge room bots | VPS, `aldgate-node@ani`, `@budi`, `@citra` | three testnet nodes; the visitor's seat pays from the hub |
| Mainnet hub | VPS, `aldgate-mainnet-hub` (fnn), wss at `ws-mainnet.91-90-80-176.sslip.io` | accepts member channels from 40 CKB |
| TLS and wss | Caddy | routes the API hosts and the hub websockets |
| Backups | `aldgate-backup.timer` | node state every 30 minutes |

Every service is a systemd unit enabled at boot.

## Setting up and deploying

- **A new server:** `infra/server/setup.sh` builds the whole testnet stack on a fresh Ubuntu machine: fnn nodes, coordinator, Caddy and the firewall. `infra/server/mainnet.sh` adds the mainnet hub and coordinator beside it.
- **Updating the server:** `bash /opt/aldgate/infra/server/deploy.sh` on the server pulls `main`, installs, restarts both coordinators and health checks both. It prints `deployed <commit>` or the error.
- **Updating the sites:** every web change needs both builds deployed, the testnet project and the mainnet project.
- **Allowing a new site origin:** add it to the coordinator's `WEB_ORIGIN` list (in the server's public settings file and in `setup.sh` and `mainnet.sh`), then restart the coordinator.
- **Mainnet withdraw:** `infra/server/mainnet-withdraw.sh` closes every mainnet hub channel to an address the operator types in.

## Configuration

Non secret settings are in the server's public environment files. Secrets (the coordinator secret, push keys, the attestor key) are in separate files readable only by root. Neither is in this repository.

| Setting | Meaning |
|---|---|
| `HUB_RPC_URL`, `HUB_WSS` | how the coordinator reaches the hub, and what it tells browser wallets |
| `ASSET` | `ckb` today; `rusd` switches shares to RUSD |
| `PLATFORM_FEES` | off on both networks during the pilot |
| `JIT_INBOUND` | just in time inbound channels; off on mainnet |
| `TOPUP_DAILY_CAP` | testnet top ups per day (default 100) |
| `DEMO_NODES` | the judge room's bot nodes and the visitor's seat |
| `WEB_ORIGIN` | allowed site origins (CORS) |

## Self healing

- **Stuck channel opens.** A channel that never got funded (for example a closed tab mid open) would keep the hub's coin reserved. Every minute the coordinator abandons any open still unfunded after six minutes (`sweepStuckOpens` in `apps/coordinator/src/hubQueue.ts`). Nothing has moved on chain at that point, so nothing is lost.
- **Channel open queue.** New wallets take turns opening channels with the hub (`POST /hub/open-slot`), because a hub keeps its CKB in one coin and two opens at once would fight over it.
- **Wallet start.** The browser wallet preloads the Fiber engine, takes it from the npm mirror after a SHA-256 check, and falls back to the site's own copy.
- **Holds.** Holds and guarantees end at least a day under Fiber's 14 day limit; a guarantee that fails to send is cancelled and reissued.

## Health check

What we check before a busy day (last run 17 December, all passing):

1. Every unit active, zero restarts, enabled at boot; disk and memory headroom; no errors in the logs for the last hour.
2. Every node's channels ready and none stuck half open.
3. The testnet hub's on chain balance and channel liquidity; the judge room's paying seat has room.
4. The test faucet: `GET /testnet/faucet` shows its balance. Each new wallet takes 200 test CKB, so 4,000 serves about 20 wallets. Refill it from the public Nervos testnet faucet.
5. Both sites' main pages, `GET /health` and `GET /network` on both coordinators, and a websocket handshake to both hubs.
6. A brand new wallet on each site in a clean browser (`video/fresh.mjs <site> peer`): it should start in well under a minute and show its peers.
7. One judge room round through `POST /demo/rooms` and `/pay`: it should settle within seconds.
8. A crawl of every page for console errors and broken links (`video/audit.mjs`).
