# Transaction cost analysis

All numbers are **measured on Stellar testnet** (fees actually charged, read back with
`stellar tx fetch fee`) by `scripts/pay-e2e.sh`, plus Caatinga's advisory `ctg estimate deploy`.
Raw data: [`costs-run.csv`](costs-run.csv) (after the rent prepay) and
[`costs-run-before-extend.csv`](costs-run-before-extend.csv) (before it, kept to show the difference).

1 XLM = 10,000,000 stroops. The USD column assumes **XLM = $0.30** — an assumption, not a quote.

## Deploy (Caatinga)

```
npx ctg estimate deploy rinde  --network testnet --source rinde-admin
  Inclusion fee: 100 stroops · Resource fee: 123,209 stroops · Total: 123,309 stroops
npx ctg estimate deploy faucet --network testnet --source rinde-admin
  Inclusion fee: 100 stroops · Resource fee: 66,904 stroops  · Total: 67,004 stroops
```

| Contract | `ctg estimate deploy` | XLM | USD |
|---|---:|---:|---:|
| `rinde` (×2: TUSD and Circle USDC) | 123,309 | 0.0123 | $0.0037 |
| `faucet` | 67,004 | 0.0067 | $0.0020 |

`ctg estimate` only covers deploys (and ZK verification) today, so invoke costs below come from the
real transactions — noted in the [friction log](../FRICTION_LOG.md).

## Per operation (measured)

| Operation | Who pays | Fee (stroops) | XLM | USD | Notes |
|---|---|---:|---:|---:|---|
| `faucet.claim` | user | 134,447 | 0.0134 | $0.0040 | creates the "claimed" entry (30-day rent) |
| `rinde.deposit` — first | user | 151,898 | 0.0152 | $0.0046 | creates the user's `Shares` entry |
| `rinde.deposit` — later | user | 10,467 | 0.0010 | $0.0003 | entry exists, no new rent |
| `rinde.create_plan` | payer | 850,228 | 0.0850 | $0.0255 | 3 new entries: plan + payer index + payee index |
| `rinde.collect` — first paid | keeper | 249,140 | 0.0249 | $0.0075 | creates the plan's `Receipts` entry |
| `rinde.collect` — paid | keeper | 149,440 | 0.0149 | $0.0045 | receipts vector grows |
| `rinde.collect` — partial / failed | keeper | 4,346 – 10,846 | ≤ 0.0011 | ≤ $0.0003 | records the attempt, no receipt |
| `rinde.withdraw` | user | 10,410 | 0.0010 | $0.0003 | |
| TUSD trustline (`change_trust`) | user | 100 | 0.00001 | ~$0 | classic op; also locks 0.5 XLM reserve |
| Payment + memo to Abroad | user | 100 | 0.00001 | ~$0 | classic op |

### A full month of the product, per user

Save once, 1 plan with 12 monthly installments, 1 PIX cash-out:

| | XLM | USD |
|---|---:|---:|
| trustline + first deposit + create plan | 0.1002 | $0.030 |
| 12 collects (paid by the keeper) | ~0.19 | ~$0.057 |
| withdraw + payment to Abroad | 0.0010 | $0.0003 |
| **Total network cost** | **~0.29** | **~$0.09** |

Compared with the money moved (e.g. 12 × $300 rent = $3,600) that is ~0.0025 %. The real cost is
the off-ramp spread/fee (Abroad's pricing; our testnet mirror assumes 0.5 % + $0.10).

## What we learned (and changed)

1. **Rent dominates.** Fees are almost entirely *refundable rent* for new ledger entries
   (`refundable_rent` column). Calls that only update existing entries cost ~0.001 XLM.
2. **The first user paid the contract's rent.** Before `deploy.sh` prepaid it, the first deposit
   after deploy cost **8.96 XLM** (see `costs-run-before-extend.csv`): `extend_ttl` on the instance
   also extends the contract's WASM. Now `scripts/deploy.sh` runs `stellar contract extend` (30 days)
   right after deploying, and that same deposit costs 0.015 XLM.
3. **TTL bumps only when low.** Entries are extended only when their TTL drops under 7 days
   (`extend_ttl(LOW, BUMP)`), not on every touch — the first version bumped every time.
4. **The keeper pays collects.** A failed `collect` still costs fees, so the keeper skips plans whose
   payer has zero savings until they top up (an empty attempt was already recorded on-chain).
   Without this, one abandoned plan cost a fee every minute forever.
