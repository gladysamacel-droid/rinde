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

1. **Save** a dollar stablecoin and **pick where it earns**: Etherfuse stablebonds (USTRY, CETES,
   TESOURO) or Blend USDC lending. The app shows each source's **live rate** and marks the best;
   one tap (`switch`) moves all your savings there without losing value. See [Yield sources](#yield-sources).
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
| `contracts/rinde` | savings in several yield strategies (shares × per-strategy NAV, `switch`, oracle-synced `set_rates`), installment plans, `collect` with Paid / Partial / Failed outcomes, receipts, late flag |
| `contracts/faucet` | 500 TUSD once per address |
| `api/` | Cloudflare Worker: keeper cron + Abroad-compatible PIX off-ramp ([docs/ABROAD.md](docs/ABROAD.md)) |
| `web/` | React + TS + shadcn/ui mobile app, es / pt / en, guided demo |
| `caatinga.config.ts` | contracts, constructor args, `postDeploy` wiring, `postDeployRead` smoke checks |

## Yield sources

| Strategy | Live rate source (read every 10 min by the Worker) | Rate on 2026-12-05 | Note |
|---|---|---|---|
| Etherfuse USTRY | `api.etherfuse.com/lookup/tokens/cost` → `current_basis_points` (public) | 3.55 % | US T-bills, USD |
| Etherfuse CETES | same | 5.34 % | Mexican bonds, **MXN — FX risk** |
| Etherfuse TESOURO | same | 11.88 % | Brazilian Tesouro, **BRL — FX risk** |
| Blend USDC | DefiLlama yields, Blend v2 mainnet USDC pool `ecf788e3-…` | 1.99 % | variable lending rate |

How it works on-chain: each strategy has its own NAV that accrues at its rate. The keeper key is the
contract's **oracle**; it calls `set_rates` when a source changes. That call first checkpoints every
NAV, so a new rate only applies from then on. `switch(user, to)` converts the user's shares at the
two NAVs. The value is preserved (tested), and new shares are rounded down. `GET /rates` on the API
shows the latest sync.

**What is real and what isn't:** the **rates are real** (live from Etherfuse and Blend). The
**custody is simulated**: on testnet the TUSD stays in the Rinde contract and the yield comes from an
admin-funded reserve. The bounty forbids real funds, Etherfuse's Stellar sandbox needs an API key and
on-ramp KYC, and Blend's testnet pools use a different test USDC. For production, each strategy
becomes an adapter that actually holds the asset: Etherfuse stablebonds via their ramp API, or
`submit` supply on the Blend pool. The NAV is then the asset's price instead of linear accrual.

## Testnet deployment

| Contract | ID |
|---|---|
| `rinde` (TUSD) | `CDKPC7EHAZVZVOXIDTP6GVNUIUEPO6GKJZ6OFUPYIUPQJWOBTROID2F5` |
| `rinde_usdc` (Circle USDC) | `CCPHGYOQAQ4Z55FP2DH6GKQFSLIR6RV6FUYOOLOHZ3ITRDGWFDNGUSMM` |
| `faucet` | `CDIUILP6PWJJYQLPSVWQA5RDANIYTXLGVBC7AWXPTW5DQ7ZUWKIM6UVT` |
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
cargo test   # 10 tests: yield accrual, strategy switch + oracle rates, due-date gating, partial → failed → late → top-up → completed,
             # cancel, withdraw to an off-ramp address, liquidity, auth, bad plans, faucet once-only
```
