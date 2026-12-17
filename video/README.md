# The demo film and the browser tests

This folder holds the sources of the [4:04 demo film](https://youtu.be/EFumJlVKK6k) and the Playwright scripts we use to test the live sites with real browser wallets. Generated files (screenshots, audio, renders and browser profiles) are not committed; the scripts below rebuild them.

## The film

Every screen in the film is a screenshot of the live site, taken while a real circle ran on CKB testnet with three browser wallets. Nothing is mocked up in an editor.

| File | What it does |
|---|---|
| `capture.mjs` | Opens three isolated browser profiles (Ani, Budi and Citra), starts their Fiber wallets, tops them up, runs a real circle round on the live testnet site and saves every screen at 2x, with click targets for the animated cursor |
| `narration.json` | The script, one entry per scene |
| `voice.py` | Speaks each scene with a neural voice (edge-tts) and saves the word timings, `captions.srt` and `transcript.md` |
| `sfx.py` | Makes the click, the whoosh and the ambient pad locally, with no stock audio |
| `timeline.mjs` | Turns the narration and word timings into `src/timeline.json`: scene lengths, word times and caption lines |
| `src/` | The Remotion composition (`Aldgate`, 1920x1080, 30 fps): browser frames, kinetic text and captions |

To rebuild it:

```bash
npm install
node capture.mjs            # screenshots into public/shots (runs a real testnet round)
python voice.py             # narration into public/voice
python sfx.py               # sounds into public
node timeline.mjs           # src/timeline.json and captions.srt
npx remotion render src/index.ts Aldgate out/aldgate-demo.mp4
```

## The browser tests

These drive real browsers against the live sites. Each wallet is a real Fiber node in its own browser profile; passwords are made fresh on every run and kept only in the local profile folder.

| Script | What it checks |
|---|---|
| `fresh.mjs <site> [peer]` | A brand new wallet in a clean browser: how long the engine and the node take to start, cross origin isolation, and with `peer` the wallet's peers |
| `rehearse.mjs` | The full rehearsal: three new wallets, the hub queue, a monthly circle with the 12 day window, three rounds and every guarantee. `RESUME=<circle id>` continues a run |
| `mnrun.mjs` | Keeps two mainnet wallets online for the mainnet proof circle and takes their screenshots on command |
| `tabtest.mjs` | A second tab warns once that the wallet runs elsewhere, and the warning clears when the first tab closes |
| `audit.mjs` | Crawls every page of both sites (`SITES=` to pick one), saves the visible text, console errors and failed requests, and checks every link |
| `shots.mjs`, `thumb.mjs` | The screenshots and the film thumbnail in [../media](../media) |
