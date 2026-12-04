# Compliance and risk assumptions

Rinde is a testnet prototype. **No real funds are used**: TUSD is a test asset we issue, the yield
is simulated, and the PIX payout is simulated by an Abroad-compatible mirror. This page lists what
would have to be true — legally and technically — to run it for real.

## Product assumptions

| Area | Testnet prototype | Production assumption |
|---|---|---|
| Dollar asset | `TUSD`, a classic asset we issue, via its SAC | Circle USDC (same contract already deployed on it: `rinde_usdc`) |
| Yield | linear 12.76 % APY paid from an admin-funded reserve | a real yield source: tokenized sovereign debt (e.g. Etherfuse CETES/TESOURO) or a regulated money-market fund token, priced by an oracle |
| Off-ramp | Abroad-compatible mirror on testnet | Abroad production API (`api.abroad.finance`) with an API key |
| Keeper | one Cloudflare Worker key | several independent keepers; `collect` is permissionless so anyone can run one |

## Compliance

- **Who is regulated.** Converting USDC to BRL and paying over PIX is done by the off-ramp partner
  (Abroad), which runs KYC/AML on its side (`kycRequired` in its transaction response). Rinde never
  holds fiat.
- **KYC in Rinde.** Not done in the prototype. In production, savings above a threshold and every
  off-ramp need KYC (via SEP-12 or the partner's flow). Brazilian rules (BCB resolutions on virtual
  asset service providers, 2025) apply to whoever offers custody and exchange to Brazilians.
- **Yield is an investment product.** Offering "money that earns" to the public is securities /
  investment regulation in most LATAM countries (CVM in Brazil, SFC in Colombia, CNBV in Mexico).
  Production would distribute the yield through a licensed issuer or fund, with disclosures. The
  demo labels everything "testnet · test money".
- **Recurring payments.** The payer authorizes the plan once (`create_plan` requires their
  signature). They can cancel at any time and the funds are never locked, so it works like a
  revocable standing order, not a debt instrument.
- **Data.** PIX keys (email, CPF, phone) are personal data under Brazil's LGPD. The prototype keeps
  them only in the mirror's KV for 7 days and in the user's browser. Production: minimize, encrypt,
  set retention.
- **Sanctions.** The off-ramp screens; on-chain addresses could also be screened before `create_plan`.

## Technical risks and how the contract handles them

| Risk | Handling |
|---|---|
| **Payer can't cover an installment** | `collect` pays what it can and records **Partial**, or **Failed** if nothing. It never reverts, so the attempt is on-chain. Retries pay only the remainder. Past the grace window, `is_late` is true. |
| **Funds stuck between legs of the PIX withdrawal** (withdrew from savings, payment to Abroad never sent) | The app keeps a local record in `withdrawn` stage and offers **Retry send** or **Back to savings**. The money is in the user's own wallet the whole time. |
| **Bank rejects the PIX / wrong amount / quote expired** | The off-ramp moves to `PAYMENT_FAILED` / `WRONG_AMOUNT` and **refunds on-chain** (`REFUNDED`, with the refund tx), or `EXPIRED` if nothing was sent. |
| **Payee has no trustline** for the asset | The SAC transfer fails and `collect` reverts, so the plan can't advance until the payee adds it. The app should check the payee's trustline at `create_plan` (not enforced on-chain, listed as follow-up). |
| **Reserve runs out** (yield owed > reserve) | `withdraw` fails with `InsufficientLiquidity` instead of paying from other users' principal. `collect` caps by liquidity. Production needs reserve monitoring and an oracle-priced real yield asset instead of a linear accrual. |
| **Rounding** | Shares burned round **up**, shares minted round **down**, so the vault never pays out more than shares are worth. Tests cover full withdrawal after accrual. |
| **Keeper fee drain** | A keeper skips plans whose payer has zero savings and a Failed last attempt. `collect` is permissionless, so a keeper outage only delays payments, it doesn't block them (the payee can collect). |
| **Admin key** | The admin can only fund the reserve. It can't move user savings, change plans, or upgrade the contract (no upgrade entry point). Losing it only stops reserve top-ups. |
| **Abroad mirror trust** | The testnet mirror holds funds sent to its deposit address. Production trust shifts to Abroad as a regulated counterparty. |
| **State expiry (TTL)** | Entries are extended to 30 days on use, and the deploy script prepays 30 days of contract rent. Plans idle longer than the TTL would need a restore. Production: a cron that extends active plans. |

## Out of scope for the prototype

Multi-currency plans (pay in BRL / COP directly), oracle-priced yield, payee-side trustline check,
KYC, notifications (WhatsApp/email when an installment is partial), and a production off-ramp key.
