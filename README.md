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

1. **Save** a dollar stablecoin. Your balance earns ~4.5 % a year (the yield of a tokenized US
   Treasury bill — simulated on testnet, see below), visible to the 7th decimal.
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
  end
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
| `contracts/rinde` | savings (shares × NAV that accrues at `apy_bps`), installment plans, `collect` with Paid / Partial / Failed outcomes, receipts, late flag |
| `contracts/faucet` | 500 TUSD once per address |
| `api/` | Cloudflare Worker: keeper cron + Abroad-compatible PIX off-ramp ([docs/ABROAD.md](docs/ABROAD.md)) |
| `web/` | React + TS + shadcn/ui mobile app, es / pt / en, guided demo |
| `caatinga.config.ts` | contracts, constructor args, `postDeploy` wiring, `postDeployRead` smoke checks |

## Testnet deployment

| Contract | ID |
|---|---|
| `rinde` (TUSD) | `CCTHD73NIXQD74EUZZOKUIXLXOCGFM46MNU5GCZUBUQ5JNC7RGVCSKBM` |
| `rinde_usdc` (Circle USDC) | `CDJRDR7HAESCIFXWYOQBMAHF5G7OXYKU3ASPZIR2F5HQT65YWTADE4KV` |
| `faucet` | `CCRJ6V2HSFLXVB7BZCNGN22GWWPJ65SE3MTFGA7CBCBUQXBP7XZKQVPO` |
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
cargo test   # 9 tests: yield accrual, due-date gating, partial → failed → late → top-up → completed,
             # cancel, withdraw to an off-ramp address, liquidity, auth, bad plans, faucet once-only
```
