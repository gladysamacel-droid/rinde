# Rinde — your money earns until the day you pay

**Savings in dollars that earn yield, installments that pay themselves on the due date, and cash-out
to PIX in Brazil through Abroad.** Stellar assets + Soroban, deployed and operated with Caatinga.

Submission for the Caatinga / GrantFox bounty **Payments & Real-World Assets** ([brief](docs/bounty-payments-rwa.md)).
Testnet only — no real funds.

- **Live app (no sign-up demo):** https://rinde.jairoamayac.workers.dev
- **Keeper + Abroad-compatible PIX API:** https://rinde-api.jairoamayac.workers.dev
- **Video script:** [docs/VIDEO_SCRIPT.md](docs/VIDEO_SCRIPT.md)

## The problem

In Latin America people set money aside for rent, school fees or sending to family. That money sits
idle until the due date, it's easy to miss a payment, and when a month is short the payment just
fails. Families split between Colombia/Venezuela and Brazil also need the money to land as reais.

## What Rinde does

1. **Save** a dollar stablecoin. Your balance earns ~12.76 % a year (the yield of tokenized Brazilian
   Treasury debt), visible to the 7th decimal.
2. **Schedule installments** to anyone: amount, frequency, count. Your savings are **not locked**:
   they keep earning until each due date.
3. On the due date, a keeper (or the payee, or anyone) calls `collect`. It pays from your savings.
   **If you don't have enough, it pays what it can and records the installment as Partial** — or
   Failed if there's nothing — and retries later for just the remainder. Late after a grace window.
4. **Cash out to PIX** via Abroad: quote in BRL, withdraw from savings, send USDC with the order
   memo, Abroad pays the PIX. If the bank rejects it, the money is refunded on-chain.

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
  R -- installment --> P[Payee]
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
| `rinde` (TUSD) | `CD7ASGSCR4PORDO2QHAFETQ6BMWNQRD57FUWRRUTRNX47LTAV5KMMXKH` |
| `rinde_usdc` (Circle USDC) | `CDRHFY2RH73RODJAIB55XXMFMYIZYUS7MPGCI73PW7EXHGUYAXHIGFDF` |
| `faucet` | `CDXRX2RH2XULK53BHD7TQGAP6DKAMVVZMKRCITNBQCOT3EQLXLBBITVL` |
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
