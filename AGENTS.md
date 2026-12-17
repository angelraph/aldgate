# Notes for people and coding agents

Read this before changing Aldgate.

## Ground rules

- **Never hold money.** No code path may let the coordinator, the hub or the treasurer take or redirect a share. If a change needs that, the design is wrong.
- **Payers keep their secrets.** A payer reveals its secret only after it has checked the hub's signed attestation that every share is held.
- **Respect Fiber's limits.** Holds end at least a day under the 14 day TLC limit; the collection window is at most 12 days. Tests in `packages/fiber/test/hold.test.ts` guard this.
- **Both networks.** Every change to `apps/web` ships to the testnet site and the mainnet site. Read the network from `lib/chain.ts` on the site, never from `process.env` inside shared code.
- **Secrets stay out of the repository.** Environment files live on the server. Never commit keys, node key files, the faucet key or `.env` files.
- **Two languages.** Every visible string has Bahasa Indonesia and English (`<L id="…" en="…" />`).
- **Be honest on the site.** Anything mocked is labelled as a mock. Claims on the site must match what is live.

## Working in the repository

```bash
pnpm install
pnpm -r test                             # all unit tests
pnpm --filter @aldgate/fiber typecheck
pnpm --filter @aldgate/coordinator typecheck
cd apps/web && npx tsc --noEmit -p .
```

- `apps/web`: Next.js 16 and React 19. The browser node lives in `lib/browserNode.ts`; one node per browser, guarded by a Web Lock.
- `apps/coordinator`: Fastify 5 with Drizzle. Business rules are in `src/service.ts` and are tested without a network.
- `packages/fiber`: shared code that both the browser and the coordinator import. Keep it free of Node only APIs.
- `scripts`: end to end runs against real testnet nodes. Their results go to `docs/`.
- `video`: the demo film (Remotion) and the browser test harness (Playwright).

## Before you push

1. Unit tests and type checks pass.
2. If you touched payments, run one real round on testnet (the judge room at `/coba` is the quickest).
3. If you touched the wallet, start a brand new wallet in a clean browser on both sites (`video/fresh.mjs`).
4. Update the site's changelog (`/kabar`) and the README if what is live changed.
