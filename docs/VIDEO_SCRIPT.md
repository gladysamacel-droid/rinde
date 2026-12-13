# Demo video (≤ 3 min)

[`docs/demo/rinde-demo.mp4`](demo/rinde-demo.mp4): 2:59, 1080p, English narration (ElevenLabs, voice "George",
`eleven_multilingual_v2`, paced ×1.15 by `build.py`), a live
walkthrough of the app on Stellar testnet, architecture diagrams, and the Caatinga commands we use.

Everything that makes it is in [`video/`](../video), so it can be rebuilt after any change:

| File | What it does |
|---|---|
| [`video/scenes.json`](../video/scenes.json) | the narration, scene by scene, and which slide / part of the recording each one shows |
| [`video/record.mjs`](../video/record.mjs) | records the live app (Playwright, phone viewport): fresh wallet → faucet → save → `switch_best` → plan → Blend market → keeper collects Paid, Paid, **Partial** → top-up → Completed → PIX cash-out. Every step is a real testnet transaction |
| [`video/slides.html`](../video/slides.html) + [`slides.mjs`](../video/slides.mjs) | the slides and diagrams, rendered frame by frame |
| [`video/vo.mjs`](../video/vo.mjs) | one MP3 per scene with the ElevenLabs API (`ELEVENLABS_API_KEY` in `.env`) |
| [`video/build.py`](../video/build.py) | fits each scene to its narration, composites the phone, crossfades, normalizes loudness |

```bash
cd video && npm install
node record.mjs        # ~8 min: waits for the keeper's real collects
node slides.mjs
node vo.mjs            # needs ELEVENLABS_API_KEY
python3 build.py       # → docs/demo/rinde-demo.mp4
```

## Scenes

| # | Screen | Narration |
|---|---|---|
| 1 | Title | This is Rinde: recurring PIX payments, funded by dollar savings that keep earning until each due date. Built on Stellar, and deployed and operated with Caatinga. |
| 2 | The problem | Millions of Venezuelans and Colombians in Brazil save in dollars, but pay rent in reais, over PIX, by hand, every month. The money waiting for the due date earns nothing. And when a month comes up short, the payment just fails. |
| 3 | **Diagram: architecture** (wallet, `rinde` × 3 markets, `yield_feed`, SACs, keeper Worker, Blend pool, Etherfuse API, Abroad → PIX) | Here's the architecture. One Rinde contract, deployed as three markets: TUSD, Circle USDC, and Blend's USDC. A Cloudflare Worker is the keeper: it calls collect every minute, and relays real yield quotes into an on-chain feed. Every installment lands at an Abroad-compatible off-ramp, and leaves as PIX. |
| 4 | App: onboarding, step 1 (`faucet.claim`) | Now, live on testnet. No sign-up: a wallet is created in the browser, and step one brings five hundred test dollars. TUSD is a classic Stellar asset, moved by Soroban through its Stellar Asset Contract. |
| 5 | App: save 100, **Move to the best** (`rinde.deposit`, `switch_best`) | I save one hundred, and it starts earning right away. The contract reads every rate from the feed, and picks the best one on-chain. One tap moves my savings there. |
| 6 | **Diagram: yield** (Etherfuse API + Blend pool → relayer → `yield_feed` → `best()`; the four strategies with the rates read on-chain) | Two adapters sit behind one strategy interface. Blend is live: savings are supplied to Blend's testnet lending pool, and earn its interest. Etherfuse bond rates are relayed into the yield feed; on testnet, the bond itself is simulated, and the app says so. |
| 7 | App: BLEND market, faucet + save | On the Blend market, my USDC really sits in the pool. |
| 8 | App: step 3, plan of 3 × 40 by PIX (`create_plan`) | Now, Ana's rent: three installments of forty dollars to her PIX key, one per minute. Only a hash of the key goes on-chain. I saved just one hundred, so the third one won't fit. On purpose. |
| 9 | **Diagram: `collect()` outcomes** (Paid / Partial / Failed → retry → `is_late`) | Nobody presses anything. On each due date, collect pays what it can. The full amount: paid. Some of it: partial. Nothing: failed. It never reverts for lack of funds, so every attempt is recorded, and retried. |
| 10 | App: keeper collects Paid, Paid, **Partial**; top-up 30 → Completed (fast-forwarded, labelled) | Paid, paid, and the third pays the twenty it can: partial on-chain, and a partial PIX. I top up thirty. The next retry charges only the missing twenty, and the plan completes. |
| 11 | App: PIX cash-out via Abroad | Then I cash out the rest, through Abroad's flow: a quote, an order, a withdrawal from savings, and a USDC payment with the order memo. Abroad sends the PIX. If the bank rejects the key, the money is refunded on-chain. |
| 12 | **Diagram: Caatinga deploy** (`caatinga.config.ts` → `ctg build` → `ctg deploy` → `ctg wire`) | Everything is deployed with Caatinga. ctg build, deploy, and wire handle six contracts, their constructor arguments, and their dependencies, from one config file. |
| 13 | Terminal, real testnet output: `ctg status`, `ctg inspect`, `ctg smoke`, `ctg read`, `ctg invoke` | And operated with it. Status and inspect check the on-chain wasm against our artifacts. Smoke runs read-only checks after every deploy. And every call in our end-to-end scripts goes through ctg invoke, and ctg read. |
| 14 | Costs (`ctg estimate deploy` + measured fees) | ctg estimate prices each deploy under 0.17 XLM. Measured on-chain, a paid collect costs about 0.015. A full year of monthly rent: about nine cents. |
| 15 | Friction log + links | We logged twenty-three Caatinga friction points, each with a repro and a workaround. Rinde: your money earns until the day you pay. |

## Caatinga commands shown

| Command | Where we use it |
|---|---|
| `npx ctg build` | `scripts/deploy.sh` |
| `npx ctg deploy --network testnet --source rinde-admin` | `scripts/deploy.sh` (`yield_feed` first, its ID injected into the three markets) |
| `npx ctg wire --network testnet --source rinde-admin` | `scripts/deploy.sh` (`postDeploy` hooks) |
| `npx ctg status --network testnet` | `scripts/deploy.sh`, [`ctg-status-testnet.txt`](ctg-status-testnet.txt) |
| `npx ctg smoke --network testnet --source rinde-admin` | `scripts/deploy.sh` (read-only checks from `postDeployRead`) |
| `npx ctg inspect <contract> --network testnet` | on-chain WASM vs artifacts |
| `npx ctg invoke <contract>.<method> … -- <args>` | every contract call in `pay-e2e.sh` / `yield-e2e.sh` ([`lib-ctg.sh`](../scripts/lib-ctg.sh)) |
| `npx ctg read <contract>.<method> …` | read-only checks in the e2e scripts; `rinde_blend.best` / `strategies` in the video |
| `npx ctg estimate deploy <contract>` | [`COSTS.md`](COSTS.md) |
