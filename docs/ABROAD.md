# PIX off-ramp via Abroad

[Abroad](https://github.com/abroad-finance/abroad) pays out stablecoins to local rails (PIX in
Brazil, Bre-B in Colombia). Its API flow, as documented in its repo (`docs/docs/quickstart.md`,
`docs/docs/workflows/create-quote.md`):

1. `POST /quote` `{amount, crypto_currency: "USDC", network: "STELLAR", payment_method: "PIX", target_currency: "BRL"}`
   → `{quote_id, expiration_time, value, fee}` (or `POST /quote/reverse` with `source_amount`)
2. `POST /transaction` `{quote_id, user_id, account_number}` → `payment_context {depositAddress, memo, amount}`
3. Send `amount` USDC to `depositAddress` **with `memo`** before the quote expires
4. Track status (webhooks / `GET /transaction/:id`)

**Abroad is production-only.** Its self-service docs say plainly that it doesn't provide a sandbox
and that API keys authenticate against `https://api.abroad.finance`. The bounty forbids real funds.

## What we built

`api/` (Cloudflare Worker `rinde-api`) mirrors those routes and fields on testnet:

| Abroad | Mirror (testnet) |
|---|---|
| `POST /quote`, `/quote/reverse` | same body, same response fields; BRL/USD 5.40 fixed; fee 0.5 % + 0.10 (our assumption, not Abroad's price) |
| `POST /transaction` | same body; `payment_context` points at a testnet deposit account and asset `TUSD` |
| funding with memo | detected on Horizon by memo = `transaction_reference` |
| status | `AWAITING_PAYMENT → PROCESSING → PAYMENT_COMPLETED`, or `PAYMENT_FAILED / WRONG_AMOUNT → REFUNDED` (refund paid back on-chain), or `EXPIRED` |
| errors | same body `{code, reason, retryable}` with Abroad's codes (`corridor_unavailable`, `minimum`, `maximum`, `invalid_request`, `server_error`) |

The PIX leg itself is simulated: a key containing `falla`/`fail` is rejected "by the bank", which
exercises the refund path. Everything before it (quote, order, on-chain transfer with memo,
detection, refund) is real on testnet.

## Recurring PIX installments (standing order)

A plan whose `payee` is the off-ramp deposit account and whose memo is `pix:<sha256(key)[0..24]>` is
a recurring PIX order:

1. The payer signs `create_plan(payer, DEPOSIT, amount, period, count, first_due, "pix:<hash>")`.
2. The app calls `POST /pix-plan {plan_id, pix_key}`. The mirror checks on-chain that the plan pays
   the deposit account and that the key hashes to the memo the payer signed. Nobody can attach their
   own key to someone else's plan, and the key itself never touches the chain.
3. On each keeper tick, the mirror compares the plan's `total_paid` with the last value it saw and
   sends the difference as a PIX. Partial installment → partial PIX; bank rejection → on-chain
   refund to the payer. `GET /pix-plan/:id` lists the payouts.

**Production assumption:** Abroad identifies orders by a per-order memo, and a Soroban transfer from
a contract can't carry a classic memo. Running this against the real Abroad needs one of these:
a standing-order API on their side (a deposit address per plan), muxed deposit addresses
(SAC transfers accept a muxed `to` since Protocol 23), or a small forwarder that receives the
installment and opens an Abroad order per payment. The mirror implements the forwarder's behavior.

## Going to production

1. `VITE_API_URL=https://api.abroad.finance` and send `X-API-Key` from a backend (never the browser).
2. Asset: Circle USDC (`rinde_usdc` market) instead of TUSD.
3. Handle `kycRequired: true` by sending the user through Abroad's KYC link.
4. Use webhooks instead of polling.

## Reproduce

```bash
scripts/offramp-pix.sh <identity> 15 ana@exemplo.com.br     # → PAYMENT_COMPLETED
scripts/offramp-pix.sh <identity> 10 falla@exemplo.com.br   # → PAYMENT_FAILED → REFUNDED (on-chain)
```
