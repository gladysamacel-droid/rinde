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
