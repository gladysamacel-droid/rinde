# Rinde — your money earns until the day you pay

**Recurring PIX payments funded by dollar savings that earn until each due date.** The rent in
Brazil, the school fee, the money for family: scheduled once, delivered as PIX through Abroad, paid
from a dollar balance that keeps earning until the second it's needed. Stellar assets + Soroban,
deployed and operated with Caatinga.

Submission for the Caatinga / GrantFox bounty **Payments & Real-World Assets** ([brief](docs/bounty-payments-rwa.md)).
Testnet only — no real funds.

- **Live app (no sign-up demo):** https://rinde.rinde-api.workers.dev
- **Keeper + Abroad-compatible PIX API:** https://rinde-api.rinde-api.workers.dev
- **Video script:** [docs/VIDEO_SCRIPT.md](docs/VIDEO_SCRIPT.md)

## Bounty checklist

| Requirement | Where |
|---|---|
| Stellar asset integrated with Soroban | TUSD (classic asset → SAC), Circle USDC SAC, Blend testnet USDC SAC; all moved by `contracts/rinde` |
| End-to-end testnet transaction | `scripts/pay-e2e.sh`, `scripts/yield-e2e.sh` (both re-run on 2026-12-11 against the IDs below) |
| Failed and partial payment states | `collect` → Paid / **Partial** / **Failed**, retries, `is_late`; PIX refund path ([table](#failed-and-partial-states)) |
| Cost estimates with `ctg estimate` | [docs/COSTS.md](docs/COSTS.md) |
| Caatinga for deploy and operations | Deploy: `caatinga.config.ts`, `scripts/deploy.sh` (`ctg build` → `deploy` → `wire` → `status` → `smoke`). Operations: every call to our contracts in `pay-e2e.sh` / `yield-e2e.sh` goes through `ctg invoke` / `ctg read` ([scripts/lib-ctg.sh](scripts/lib-ctg.sh)); `ctg inspect` checks on-chain WASM vs artifacts. Status: [docs/ctg-status-testnet.txt](docs/ctg-status-testnet.txt) |
| No real funds | testnet only; test assets; PIX payout simulated |
| Testnet IDs and artifacts | [below](#testnet-deployment), [`caatinga.artifacts.json`](caatinga.artifacts.json) |
| Compliance and risk | [docs/COMPLIANCE_RISK.md](docs/COMPLIANCE_RISK.md) |
| Demo video (≤ 3 min) | [docs/demo/rinde-demo.mp4](docs/demo/rinde-demo.mp4): 2:59, narrated, live testnet run + architecture diagrams + the `ctg` commands; rebuilt by [`video/`](video) ([script](docs/VIDEO_SCRIPT.md)) |
| Caatinga friction log | [FRICTION_LOG.md](FRICTION_LOG.md) (23 items) |

## The problem

Millions of Venezuelans, Colombians and Bolivians live in or send money to Brazil, and many people
in the region keep savings in dollars to escape inflation. Their recurring obligations — rent, school,
family support — are in **reais, over PIX**. Today that means: hold dollars, remember every month,
convert at whatever rate that day, send a PIX by hand. The money waiting for the due date earns
nothing, and when a month is short the payment simply fails, with no record of a partial payment.

## What Rinde does

1. **Save** a dollar stablecoin and **pick where it earns**. The options are **Blend's lending pool**
   (the money really goes into the pool) or **Etherfuse stablebonds** (USTRY, CETES, TESOURO),
   whose real rate the contract reads from an on-chain feed. On testnet the bond itself is simulated. One tap
   (`switch`) moves all your savings without losing value. [Two adapters](#yield-two-adapters-behind-one-strategy-interface).
2. **Schedule installments to a PIX key** (or to any Stellar account): amount, frequency, count.
   Your savings are **not locked**: they keep earning until each due date. The PIX key is never put
   on-chain — the plan stores only `pix:<sha256(key)>`, signed by the payer.
3. On the due date, a keeper (or the payee, or anyone) calls `collect`. It pays from your savings.
   **If you don't have enough, it pays what it can and records the installment as Partial** — or
   Failed if there's nothing — and retries later for just the remainder. Late after a grace window.
4. Every amount the plan pays lands at the off-ramp and goes out as **PIX** (Abroad). A partial
   installment becomes a partial PIX; a bank rejection is refunded on-chain to the payer.
5. **Cash out anytime** to PIX: quote in BRL, withdraw from savings, send USDC with the order memo.

## How it differs from what already exists (checked with Raven / Stellar ecosystem data)

| Project | What it does | Gap Rinde fills |
|---|---|---|
| Yield2Pay (Stellar PULSO) | a company deposits; yield pays its subscriptions | B2B, pays from yield only; no fiat delivery, no partial-payment states |
| PigFi (live) | dollar savings app for LATAM families | savings only; no scheduled payments |
| TroqPay Private Yield (HackMeridian winner) | private B2B payments over DeFindex vault shares | B2B, no recurring schedule, no PIX out |
| Pledge / Blendlord (HackMeridian) | rental deposits that earn yield | a deposit held in escrow, not recurring rent paid out |
| DeFindex (live, ~$17.8M TVL per Raven/Scout) | tokenized vaults that route stablecoins to Blend and others | yield only; no scheduled payments, no PIX. Production Rinde should hold a DeFindex vault share instead of its own Blend adapter |
| Backyard (live) | users build their own stablecoin yield strategy across sources | the same "pick your yield" idea; no payment plans or PIX delivery |
| Fermah Pay (in development) / Smart Treasury (live) | prepaid billing with scheduled charges / programmable treasury with scheduled operations | B2B; no yielding savings behind the schedule, no partial-payment record, no PIX delivery |
| Brazil's PIX Automático | recurring PIX debits | from a BRL bank account; no dollar savings, no yield |

Rinde is the recurring **PIX** standing order funded from **yielding dollar savings**, with every
partial or failed installment recorded on-chain.

## Architecture

```mermaid
flowchart LR
  U[User wallet<br/>demo key · Freighter · Privy] -- deposit / withdraw / create_plan / cancel --> R
  subgraph Soroban [Soroban · deployed with ctg]
    R[rinde<br/>savings shares + plans]
    F[faucet]
    RU[rinde_usdc<br/>same WASM on Circle USDC]
    RB[rinde_blend<br/>same WASM on Blend testnet USDC]
  end
  RB -- submit supply / withdraw --> BP[(Blend v2 testnet pool<br/>real lending yield)]
  EF[(Etherfuse API<br/>stablebond rates)] --> K
  K -- push quotes --> YF[yield_feed<br/>on-chain quotes]
  K -- sync() --> R
  R -. reads rates cross-contract .-> YF
  RB -. best() / sync() .-> YF
  R -- transfer --> SAC[(TUSD Stellar Asset Contract<br/>classic asset TUSD:G…)]
  F -- transfer --> SAC
  RU -- transfer --> USDC[(Circle USDC SAC)]
  K[Keeper cron · Worker] -- collect(id) every minute --> R
  R -- installment --> P[Payee: Stellar account]
  R -- installment --> A
  U -- payment + memo --> A[Abroad deposit<br/>testnet mirror]
  A -- PIX BRL --> B[(Bank · simulated)]
  A -. refund on failure .-> U
```

| Piece | Where |
|---|---|
| `contracts/rinde` | savings in several yield strategies (shares × per-strategy NAV, `switch`, oracle-synced `set_rates`), installment plans, `collect` with Paid / Partial / Failed outcomes, receipts, late flag |
| `contracts/yield_feed` | on-chain quotes (bps + USD price) per yield source, written by the relayer key and read by Rinde |
| `contracts/faucet` | 500 TUSD once per address |
| `api/` | Cloudflare Worker: keeper cron + Abroad-compatible PIX off-ramp ([docs/ABROAD.md](docs/ABROAD.md)) |
| `web/` | React + TS + shadcn/ui mobile app, es / pt / en, guided demo |
| `caatinga.config.ts` | contracts, constructor args, `postDeploy` wiring, `postDeployRead` smoke checks |

## Yield: two adapters behind one strategy interface

Every Rinde market holds a list of strategies. Each one has a `key` in the on-chain **`yield_feed`**
contract and is one of two adapters:

| Adapter | What the contract does | Rate | Status on testnet |
|---|---|---|---|
| **Blend** (`live = true`) | Supplies and withdraws the user's tokens in the **Blend v2 testnet pool** through cross-contract `submit`. NAV = Rinde's bToken position × the pool's `b_rate` | `BLEND_USDC` in `yield_feed`, computed by the relayer from the pool's own state | **Real**: the money is in the pool and earns its interest |
| **Etherfuse** (`live = false`) | Accrues at the stablebond rate it reads **cross-contract from `yield_feed`** on each `sync()`, checkpointing the NAV first | `USTRY` / `CETES` / `TESOURO` in `yield_feed`, relayed from Etherfuse's published API (`current_basis_points`, plus `token_cost_in_usd` as the price) | **Real rate feed on-chain. On testnet the bond itself is not held: the yield is paid from an admin reserve.** |

- **Choosing the best is on-chain.** `best()` reads every quote from `yield_feed` and returns the highest one, skipping quotes older than a day. `switch_best(user)` syncs the rates and moves the user there. `switch(user, i)` moves the user to a specific strategy. Value is preserved; rounding goes against the depositor by a few stroops at most.
- **Relayer.** It works like a Reflector-style price relayer. Every 10 minutes the `rinde-api` Worker reads Etherfuse's API and the Blend pool, calls `yield_feed.push(...)`, then calls `sync()` on each market. `sync()` is permissionless and can only copy what the feed says; `push` checks the relayer's signature and rejects rates above 50 %. `GET /rates` shows the last run with its tx hashes.
- **Blend, verified on testnet:**
  - A 20 USDC deposit gave Rinde a 186.29 bUSDC position.
  - `switch` emptied the position and refilled it, and `collect` paid the payee straight from the pool.
  - `withdraw` left 4 bTokens of dust.
  - The testnet APR (~15 %) is high because testnet utilization is ~90 %. Blend's **mainnet** USDC APY (~2 %, DefiLlama) is reported in `GET /rates` for reference.
- **Which markets have which adapters:**
  - **`rinde_blend` (BLEND market)** has the Blend adapter plus the three Etherfuse ones.
  - **TUSD and Circle USDC** have only Etherfuse, because Blend's testnet pool holds its own USDC.
  - Test USDC for Blend comes from Blend's testnet faucet (BLND) swapped on its testnet Comet pool. The app's `faucet_blend` gives 50.
- **Production:**
  - The Etherfuse adapter would buy and redeem the stablebond through Etherfuse's ramp API (it needs an API key and KYC; there is no public testnet issuer). Its NAV would come from `price_usd` in the feed instead of linear accrual.
  - The Blend adapter could be replaced by a [DeFindex](https://defindex.io) vault.

## Testnet deployment

| Contract | ID |
|---|---|
| `rinde` (TUSD) | `CBZL4OS5Q2HCPAO2STGKJDWQDBVIGNPPPQFJQRC2OBRBH7VOFMUHZBXQ` |
| `rinde_usdc` (Circle USDC) | `CBB2HQ466VYPK6RUKKXTNJFCPE7RQFBSI2P7JFCE7GWAXVNAVYT6TU3C` |
| `rinde_blend` (Blend testnet USDC → Blend pool) | `CDBU5ZDKWOPOS2U3KMEXE33KLDZWKUGBR7OVVW5RKC3Z7EMCKEE4NC55` |
| `yield_feed` (Etherfuse + Blend quotes, relayed) | `CAPU2D6BE5KFOA5OIAXJMEFAQYZTR4YBTCBGJYGO6IUI4C24XR2KCVW7` |
| `faucet` | `CBFLGY64CQAKHFHJRNZD5KYOXOBMJUP7P2AUQTZVBWMJ4ZQHQ3PZP6NP` |
| `faucet_blend` | `CBLN4GPDMW3NQFQTMXJJDNNCMVKB3YMHIIY75I64IDCJIZTUPRXVYKFT` |
| Blend v2 TestnetV2 pool (Blend's) | `CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF` |
| TUSD SAC (`TUSD:GABSOASP…FK72`) | `CDKXIVW2Y65ABOGHXKXRHNL3HAFWF7FQSS4PP33YWFDYSQBPDQ4N6B5N` |
| Circle USDC SAC | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |

All artifacts (WASM hashes, deploy args, history): [`caatinga.artifacts.json`](caatinga.artifacts.json) ·
`ctg status`: [docs/ctg-status-testnet.txt](docs/ctg-status-testnet.txt)

## Reproduce

Requirements: Rust + `wasm32v1-none`, Stellar CLI, Node 20+. Every script stops at the first error.

```bash
npm install
scripts/setup-asset.sh            # identities + TUSD classic asset + its SAC (once)
scripts/deploy.sh                 # cargo test → ctg build → ctg deploy → ctg wire → stock faucet → prepay rent
scripts/pay-e2e.sh                # full payment run: faucet, save, 3 installments, PARTIAL, FAILED, top-up, completed, withdraw
scripts/yield-e2e.sh              # both adapters: deposit into the Blend pool, feed sync, best(), switch, switch_best, collect from the pool
scripts/offramp-pix.sh <id> 15 ana@exemplo.com.br     # PIX cash-out via the Abroad flow
scripts/offramp-pix.sh <id> 10 falla@exemplo.com.br   # bank rejects → refunded on-chain
npm run web                       # app on http://localhost:5175
```

`pay-e2e.sh` / `yield-e2e.sh` append every transaction's real fee to `docs/costs-run.csv` / `docs/costs-yield.csv`.

## Failed and partial states

| Situation | What happens |
|---|---|
| PIX plan installment paid / partial | the off-ramp sees `total_paid` grow and sends that delta as PIX (partial PIX if partial) |
| PIX plan, bank rejects the key | the delta is refunded on-chain to the payer |
| Payee account without the asset's trustline | the app refuses to create the plan (it could never be paid) |
| Installment due, savings short | `collect` pays what it can → **Partial** (`paid_cur` < `amount`), emits `partial` |
| Installment due, savings empty | `collect` pays 0 → **Failed**, attempt counted, emits `failed` (no revert) |
| Retry | pays only the remainder; receipt records how many attempts it took |
| Past due + grace | `is_late(id)` = true |
| Not due yet / cancelled | `NotDue` / `NotActive` errors |
| PIX: withdrew but didn't send | app shows **Retry send** / **Back to savings**; money is in the user's wallet |
| PIX: bank rejects, wrong amount | `PAYMENT_FAILED` / `WRONG_AMOUNT` → **REFUNDED** on-chain |
| PIX: quote expired | `EXPIRED`, nothing moved |

## Docs

- [Transaction cost analysis](docs/COSTS.md) — `ctg estimate` + measured fees
- [Compliance and risk assumptions](docs/COMPLIANCE_RISK.md)
- [Abroad PIX off-ramp](docs/ABROAD.md)
- [Caatinga friction log](FRICTION_LOG.md)
- [Demo video script](docs/VIDEO_SCRIPT.md)

## Tests

```bash
cargo test   # 13 tests: yield feed, switch_best via the feed, yield accrual, strategy switch + oracle rates, Blend live strategy vs a mock pool, due-date gating, partial → failed → late → top-up → completed,
             # cancel, withdraw to an off-ramp address, liquidity, auth, bad plans, faucet once-only
```
