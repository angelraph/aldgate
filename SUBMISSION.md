# Aldgate: hackathon submission

Our answers for **Show Me the Use Case: the Fiber Network Product Hackathon** on CKBoost (Quest 2, project details, and Quest 3, project submission). The Quest 3 submission was confirmed on chain on 17 December 2026. Numbers and facts are as they stood on that day; the [README](README.md) has the current state.

| | |
|---|---|
| Testnet app | https://aldgate-five.vercel.app |
| Mainnet app | https://aldgate-mainnet.vercel.app |
| Demo film | https://youtu.be/EFumJlVKK6k |
| Two minute judge room | https://aldgate-five.vercel.app/coba |
| Proof | https://aldgate-five.vercel.app/bukti |
| Verifier | https://aldgate-five.vercel.app/verifikasi |
| Code | https://github.com/angelraph/aldgate |

## Quest 2: Share your project details

### 1. Team update

N/A. I am building alone so far. I did the product, design, Fiber integration and server work myself. I am looking for two people: a developer who knows Fiber well, and a real arisan organiser who will run a circle with their members and tell me what breaks.

### 2. Team name

Aldgate

### 3. Project overview

Aldgate is an arisan app where nobody holds the pot. An arisan is a rotating savings group: everyone pays the same share each round and one member takes the whole pot, until everyone has had a turn. Today the treasurer collects the cash or the transfers and passes it on, so the whole group depends on one person being honest.

On Aldgate each share is a Fiber hold invoice that can only pay that round's recipient. The shares sit locked until every member has paid. Then they all settle at once. If the round does not fill before the window closes, every share goes back to the person who paid it. The treasurer still runs the group, sets the schedule and reminds people, but never touches the money, and neither do we.

It is for Indonesian arisan treasurers and their members first: neighbourhood groups, office groups, family groups and market traders.

### 4. Problem or pain point

Arisan is everywhere in Indonesia. In the 2016 Financial Inclusion Insights survey 22 percent of Indonesian adults said they had used an arisan, and older household surveys put participation even higher. It works because people trust each other. It fails in one place: the person holding the money.

That failure is common and it is expensive. In 2025 alone there were police reports for arisan fraud of about Rp6 billion with around 350 victims in Malang, close to Rp30 billion and about 130 victims in a case around a Jakarta influencer, and Rp5 billion in Kediri. OJK warned the public about illegal online arisan in May 2025. The Supreme Court has ruled that an online arisan admin who takes the money and does not pay can be jailed for fraud, which tells you how often it reaches court.

Smaller failures happen every week and never reach the news: a member who took the pot early stops paying, the treasurer "lends" the pot to a relative, or a transfer goes to the wrong account. People cope today by only joining arisan with people they know well, by keeping cash in envelopes, or by using a bank pocket where the bank and the organiser still hold the money.

### 5. Value proposition

Your arisan works the way it always has, but the pot can only go to the person whose turn it is, and if the round does not fill, everyone gets their money back by itself. You no longer have to trust the treasurer with the money.

### 6. Target audience

The buyer is the arisan treasurer (bendahara). They do the work, they carry the blame when money goes missing, and they decide which tool the group uses. The users are their members: mostly women, many of them small traders and housewives, who already pay each other through bank apps and e-wallets and organise everything in WhatsApp.

We start with groups of 5 to 30 people that meet weekly or monthly with shares of Rp50,000 to Rp1,000,000.

Not for: people who want interest or investment returns, very large "arisan" run by strangers online that are really investment schemes, and people who have no phone.

### 7. Market research and size

What I did: read the published research on arisan participation (IFLS and FII 2016), went through news reports of arisan fraud from 2022 to 2025, looked at the existing tools (Bank Jago Arisan Pocket, arisan apps on the Play Store, spreadsheets and WhatsApp), and studied about 55 other Fiber hackathon entries so Aldgate does not repeat them. There is a short survey for arisan members and treasurers on the site (https://aldgate-five.vercel.app/survei). I have not yet run formal interviews with treasurers; that is the first job after the hackathon, together with a pilot circle.

Sizing, with the assumptions shown:
TAM: about 190 million Indonesian adults, 22 percent of whom have used arisan, gives roughly 40 million people. If a typical member pays Rp200,000 a month, that is about Rp8 trillion a month moving through arisan.
SAM: people in arisan who already pay with a phone (bank app or e-wallet) and organise in WhatsApp. Assume half, so about 20 million people in about 1.5 million groups of 12 to 15.
SOM in three years: 0.5 percent of those groups, about 7,500 circles, reached through treasurers, PKK and community organisers, and cooperatives.

The same pattern exists as ajo and esusu in Nigeria, chama in Kenya, tanda in Mexico and chit funds in India, so the product travels if Indonesia works.

### 8. Competition and differentiation

Today people use cash and envelopes, bank transfers to the treasurer, spreadsheets and WhatsApp, a few arisan apps that only keep the record, and Bank Jago's Arisan Pocket, where the money sits in the bank and the organiser controls the pocket. In every one of these someone holds the money.

On Aldgate nobody does. A share can only pay the round's recipient, all shares settle together or none do, and the record of every round is a hash chain that each member checks in their own browser. On top of that we built things that only make sense with hold payments: a rolling guarantee (jaminan bergulir) so the member who already took the pot cannot walk away, sealed bid arisan (lelang) where the bid is taken off everyone's share, and a draw for the order that anyone can verify.

Why now: Fiber gives cheap hold payments with real expiry, and Fiber nodes now run inside a browser tab, so a member does not need to install anything. Copying the app screens is easy. Copying the trust of treasurers who have run real circles on it, plus their track record (Rapor), is not.

### 9. Product-market fit

Arisan is already a habit. People meet every week or month for years, so we do not need to create the behaviour, only make it safer. What I think will make people stay: the treasurer's job gets easier (reminders, schedule, no chasing transfers), and members can see their money cannot be taken.

How I will know it is working: the share of circles that finish all their rounds, how many treasurers start a second circle, how many members later start their own circle, and the on time payment rate per round. None of this depends on token rewards.

### 10. Validation and traction

On 15 December three separate browser wallets ran a real circle on CKB testnet: they created and joined it through the site, paid from their browsers, and the recipient's browser settled the pot by itself.

On 17 December a fresh circle with three new browser wallets ran all three rounds from start to finish through the site, one tap per payment. The rounds settled in 203, 151 and 62 seconds from opening, the rolling guarantee was locked each round and released at the end, and the record has 66 events and 3 hub signatures (https://aldgate-five.vercel.app/bukti).

Earlier test runs covered a member who does not pay (every share refunded), a guarantee covering a missed share, sealed bids, and the hub opening a channel just in time for a recipient with too little inbound capacity. Across all runs the coordinator has recorded 7 settled rounds, 16 settled shares and 4 refunds.

Honest note: these are test wallets operated by me, not real arisan members yet. The next step is one real circle with a real treasurer.

### 11. User experience, onboarding and go-to-market

Onboarding: the treasurer opens the site, names the circle, picks the share, the number of members and the schedule, and gets a WhatsApp invite with a code. Members tap the link, type their name and phone, and their wallet starts in the browser with a passkey or a password. No app store, no seed phrase. When a round opens they get an alert and pay with one tap. The recipient does not even need to be online: shares wait locked for up to 13 days and settle the next time they open Aldgate. The site is in Bahasa Indonesia first, with English.

Go to market: through treasurers, because one treasurer brings 10 to 30 members. Channels are PKK and RT/RW groups, market trader associations, office groups, cooperatives, and the Indonesian WhatsApp and TikTok communities where people already talk about arisan scams. Each finished circle gives the treasurer a public track record (Rapor) they can show the next group.

Money in and out in rupiah needs a partner (an e-wallet or exchange that sells stable value on Fiber). That part is mocked today and is clearly marked in the app.

### 12. Revenue model and sustainability

A flat Rp1,000 per payer per round, paid as its own Fiber payment that only settles if the round settles. For 10 people at Rp500,000 that is Rp9,000 a round, about 0.2 percent of the pot. Nothing is charged on a refunded round. Treasurers of many circles could pay a small monthly plan for extra tools (several circles, exports, reminders by WhatsApp).

Costs are low: one Fiber hub and one coordinator on a small rented server, plus channel liquidity. About 120 active circles of 10 already cover the server. There are no token incentives in the model. The main assumption to test is whether treasurers will accept a fee at all when cash is free, so the first months would stay free during the pilot.

### 13. Fiber use and system design

Each share is a Fiber hold invoice. The flow:

1. The circle draws the round's recipient with a seed that was committed at the start, so anyone can check the draw.
2. Each payer's node makes a secret and sends only its hash. The recipient's node issues one hold invoice per payer for that hash and that amount.
3. Payers pay from their browser node through the Aldgate hub. The payment sits held on the recipient's node.
4. The coordinator checks every hold with the hub (it signs an attestation of what it sees) and only when all N are held do payers reveal their secrets. The recipient's node settles them all together.
5. If the window ends short, the holds expire or are cancelled and every share returns.

The member and recipient nodes run in the browser using the fiber-pay browser SDK (WASM Fiber node, passkey or password). The hub is fnn v0.10.1 on a VPS and only routes. The coordinator (Fastify and Postgres) keeps the schedule and a hash chained record, but never holds money or secrets it could use alone. The rolling guarantee is also a hold invoice, from the last recipient to the next one. The platform fee is a separate hold invoice that settles with the round.

Why Fiber: the whole idea needs a payment that is locked for one person and can still come back by itself. Hold invoices with expiry do exactly that, and the fees are low enough for Rp1,000 payments. Architecture and diagrams: https://github.com/angelraph/aldgate#readme and https://aldgate-five.vercel.app/cara-kerja

### 14. Technical implementation and roadmap

Stack: Next.js 16 and React 19 web app (Bahasa and English, PWA, Web Push), @fiber-pay/sdk 0.3.3 browser node, @ckb-ccc/core 1.25 for on chain parts, Fastify 5 coordinator with Postgres and Drizzle, fnn v0.10.1 hub on a VPS, TypeScript everywhere. 28 tests in the Fiber package and 26 in the coordinator, CI on GitHub.

Works now on CKB testnet: create and join circles, browser wallets with one tap top up, hold invoice shares, settle together or refund together, verifiable draw, rolling guarantee, sealed bid arisan, hub attestation, push and WhatsApp reminders, schedule that opens rounds by itself, offline recipient settles on return, record you can verify in the browser, a two minute judge room. A mainnet build is live with small CKB amounts.

Mocked or not done: rupiah cash in and out (partner needed), phone OTP, the cooperative legal wrapper, dispute handling, RUSD (the faucet was broken and my Stable++ mint got stuck, so the runs use CKB), a recorded mainnet run (the mainnet build is live with small CKB amounts, but every recorded proof run so far is on testnet), and an own LSP (only in the fnn v0.11 release candidate, so recipients settle when they come back instead).

Next: RUSD or another stable asset, a rupiah partner, a pilot with real treasurers, an LSP once v0.11 is stable, and an Android wrapper.

### 15. Security, regulation and key risks

Security: nobody can redirect a share because the invoice is bound to the recipient's node key and checked by the hub. The coordinator cannot settle anything alone because the payers hold the secrets. Keys stay on the member's device behind a passkey or password. Risks that remain: a lost device means a lost wallet unless the member closes the channel first, a hold can last at most about 14 days so the window is capped at 13, and the hub is a single route today.

Regulation: in Indonesia, collecting money from the public can fall under OJK rules, and arisan scams have pushed OJK to warn the public. Aldgate never holds or pools money, which is the main thing that keeps it out of deposit taking, but I need Indonesian legal advice on payments rules, on how a stable token is treated, and on a cooperative structure for treasurers. Personal data is limited to a name and a hashed phone number (UU PDP applies).


## Quest 3: Project submission

### 1. Project pitch

Aldgate is an arisan app where nobody holds the pot: each share is a Fiber hold invoice locked to that round's recipient, and they all settle together or all come back. It is for Indonesian arisan treasurers and their members, who today have to trust one person with everyone's money and too often lose it.

### 2. Demo video

https://youtu.be/EFumJlVKK6k

### 3. Hosted demo and testing instructions

Hosted: https://aldgate-five.vercel.app (CKB testnet). Mainnet build with small CKB amounts: https://aldgate-mainnet.vercel.app (a full 3 round circle settled there on 17 December, see /bukti)

Fastest check (2 minutes): open https://aldgate-five.vercel.app/coba and press Pay in the judge room. Three bot members on real testnet nodes pay with you and the round settles in a few seconds. Then try the second room, where one member vanishes and every share comes back.

Full journey (about 10 minutes): open /dompet in two browsers (for example Chrome and a private window), start a wallet with a password in each and press "Get 200 test CKB". In the first browser go to /buat, create a circle with 3 members, and share the invite code. Join from the other browser(s). As treasurer press "Start the circle", then "Open now". Each member presses "Pay from browser wallet". Keep the recipient's tab open, or open it later, and the pot settles.

Check the proof yourself: https://aldgate-five.vercel.app/verifikasi re-checks the record chain, the draw and the hub signatures in your browser. Every run with payment hashes: https://aldgate-five.vercel.app/bukti

### 4. What works now and what comes next

Works today on testnet: everything in the journey above, from creating a circle to settling or refunding, with real Fiber nodes in the browser. New since quest 2: on 17 December a whole circle ran from three browser wallets, three rounds all settled and every guarantee released (on /bukti). Fixes from that testing: the browser node no longer crashes when several people top up at once, a top-up that is refused now says so right away, people on one office network no longer block each other, and the testnet hub checks its own balance before opening a channel. The demo video walks through a fresh circle recorded the same day.

Also new: on 17 December a full circle ran on CKB mainnet with real CKB (aldgate-mainnet.vercel.app, circle c_gra0Fsnrs2TFhw): three rounds settled with 2 CKB shares, the rolling guarantee locked and released, 67 chained events, on /bukti with its evidence file. The treasurer used their own browser wallet; the other two members were browser wallets we ran with a script. That run found and fixed five mainnet-only bugs (testnet contracts in the browser node, hub channel minimum, invite link, invoice currency, and holds too close to Fiber's 14 day limit), and the wallet can now send its whole on-chain balance, not only close channels.

Mocked or incomplete: rupiah in and out, phone OTP, the cooperative wrapper, disputes, RUSD (runs use CKB), and an own LSP.

Next: a pilot with one or two real treasurers, a stable asset and a rupiah partner, then the LSP and an Android wrapper.

AI tooling allowance: yes, I would like to claim it. I used Claude (Anthropic) as a coding assistant for building, testing and producing the demo video.

## Sources

- FII 2016 (https://finclusion.org/blog/fii-updates/financial-inclusion-in-indonesia-lessons-from-the-2016-fii-data.html)
- Malang case (https://www.metrotvnews.com/read/koGCdPOg-350-warga-malang-jadi-korban-arisan-online-kerugian-capai-rp6-miliar)
- Jakarta case (https://megapolitan.kompas.com/read/2025/03/25/11583951/korban-penipuan-arisan-bodong-selebgram-capai-130-orang-total-kerugian-rp)
- Kediri case (https://rri.co.id/kediri/hukum/kriminalitas/2046380/tertipu-arisan-fiktif-korban-rugi-rp5-m)
- OJK warning (https://finansial.bisnis.com/read/20250531/90/1881332/ojk-minta-masyarakat-waspadai-arisan-online-ilegal-sasar-ibu-rumah-tangga-kaum-muda)
- Supreme Court ruling (https://marinews.mahkamahagung.go.id/putusan/landmark-decision-jerat-pidana-bagi-admin-arisan-online-0dX)
