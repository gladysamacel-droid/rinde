# Rinde — your money earns until the day you pay

**Recurring PIX payments funded by dollar savings that earn until each due date.** The rent in
Brazil, the school fee, the money for family: scheduled once, delivered as PIX through Abroad, paid
from a dollar balance that keeps earning until the second it's needed. Stellar assets + Soroban,
deployed and operated with Caatinga.

Submission for the Caatinga / GrantFox bounty **Payments & Real-World Assets** ([brief](docs/bounty-payments-rwa.md)).
Testnet only — no real funds.

- **Live app (no sign-up demo):** https://rinde.jairoamayac.workers.dev
- **Keeper + Abroad-compatible PIX API:** https://rinde-api.jairoamayac.workers.dev
- **Video script:** [docs/VIDEO_SCRIPT.md](docs/VIDEO_SCRIPT.md)

## The problem

Millions of Venezuelans, Colombians and Bolivians live in or send money to Brazil, and many people
in the region keep savings in dollars to escape inflation. Their recurring obligations — rent, school,
family support — are in **reais, over PIX**. Today that means: hold dollars, remember every month,
convert at whatever rate that day, send a PIX by hand. The money waiting for the due date earns
nothing, and when a month is short the payment simply fails, with no record of a partial payment.

## What Rinde does

1. **Save** a dollar stablecoin and **pick where it earns**. The options are **Blend's lending pool**
   (a real cross-contract integration: the money goes into the pool) or the rate of **Etherfuse
   stablebonds** (USTRY, CETES, TESOURO; real rate, investment simulated on testnet). One tap
   (`switch`) moves all your savings without losing value. [What's real and what's simulated](#yield-sources-what-is-real-and-what-is-simulated).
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
  K -- set_rates (Etherfuse API rates) --> R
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
| `contracts/faucet` | 500 TUSD once per address |
| `api/` | Cloudflare Worker: keeper cron + Abroad-compatible PIX off-ramp ([docs/ABROAD.md](docs/ABROAD.md)) |
| `web/` | React + TS + shadcn/ui mobile app, es / pt / en, guided demo |
| `caatinga.config.ts` | contracts, constructor args, `postDeploy` wiring, `postDeployRead` smoke checks |

## Yield sources: what is real and what is simulated

| Strategy | Where the money is | Where the rate comes from | Status on testnet |
|---|---|---|---|
| **Blend USDC** (market `rinde_blend`) | **In the Blend v2 testnet pool** `CCEBVDYM…4HGF`: Rinde calls the pool's `submit` (supply / withdraw) cross-contract | The pool's own `b_rate`. NAV = Rinde's bToken position × b_rate | **Real integration** |
| Etherfuse USTRY / CETES / TESOURO | In the Rinde contract | Live from `api.etherfuse.com/lookup/tokens/cost` (`current_basis_points`), synced on-chain by the oracle key every 10 min | **Real rate, simulated investment.** Etherfuse's sandbox needs an API key and on-ramp KYC; testnet issuers aren't public. The yield is paid from an admin reserve |

- **Blend is real end to end on testnet.**
  - Deposits, `switch`, `collect` and `withdraw` move tokens into and out of the actual pool.
  - Interest accrues from real borrowers on that pool. Its testnet supply APR (~15 % today, because testnet utilization is ~90 %) is computed by the Worker from the pool's state. The Blend **mainnet** USDC APY (~2 %, DefiLlama) is shown in `GET /rates` for reference.
  - Verified on testnet: a 20 USDC deposit gave Rinde a 186.29 bUSDC position. Switch out → position 0; switch back; `collect` paid the payee straight from the pool; `withdraw` left 4 bTokens of dust.
  - The test USDC comes from Blend's testnet faucet (BLND) swapped on Blend's testnet Comet pool. The app's `faucet_blend` hands out 50.
- **TUSD and Circle USDC markets** offer only the Etherfuse strategies. Blend's testnet pool holds its own USDC, not ours, so a "Blend" strategy there would be fake. We left it out.
- The app labels each strategy **"Real · pool Blend testnet"** or **"Real rate · simulated investment"**.
- **Rounding** always goes against the depositor (shares burned round up, minted round down). Switching moves at most a few stroops.
- **Production:** Etherfuse becomes an adapter that buys and sells the stablebond through their ramp API. Its NAV is then the bond's USD price (`token_cost_in_usd`), not linear accrual. For Blend, a [DeFindex](https://defindex.io) vault could replace the in-house adapter (see positioning above).

## Testnet deployment

| Contract | ID |
|---|---|
| `rinde` (TUSD) | `CDYXLS4EB57EZ5KTJDEMI6Q4QEIYUF6S7QLZ45WKW6EGDV5KMQRGCDMI` |
| `rinde_usdc` (Circle USDC) | `CACKE7PUO76CSREUAVOQYZOSUT4S7CH5OSY7MWGEE4PEMJ5FT774HKPD` |
| `rinde_blend` (Blend testnet USDC → Blend pool) | `CAXCPKQYCAV5PQJ6LPZFR2IDH232BZSG2XN724I7DMXT3DMGGONORGS5` |
| `faucet` | `CDIUILP6PWJJYQLPSVWQA5RDANIYTXLGVBC7AWXPTW5DQ7ZUWKIM6UVT` |
| `faucet_blend` | `CC64N5S33WGMANGVFJR2RA6X362KKFTKZXRFGSCX6IS46UNTRYTBPMPJ` |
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
scripts/offramp-pix.sh <id> 15 ana@exemplo.com.br     # PIX cash-out via the Abroad flow
scripts/offramp-pix.sh <id> 10 falla@exemplo.com.br   # bank rejects → refunded on-chain
npm run web                       # app on http://localhost:5175
```

`pay-e2e.sh` appends every transaction's real fee to `docs/costs-run.csv`.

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
cargo test   # 11 tests: yield accrual, strategy switch + oracle rates, Blend live strategy vs a mock pool, due-date gating, partial → failed → late → top-up → completed,
             # cancel, withdraw to an off-ramp address, liquidity, auth, bad plans, faucet once-only
```
