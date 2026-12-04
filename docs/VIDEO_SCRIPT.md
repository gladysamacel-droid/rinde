# Demo video script (≤ 3 min)

Record at https://rinde.jairoamayac.workers.dev on a phone-sized window. Start a fresh demo
(More → log out) so every step runs live. Total ≈ 2:50.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:15 | Onboarding slides | "In Latin America you set aside money for rent, school or your family, and it sits still. Rinde keeps it earning until the exact second it pays — and lets you cash out to PIX in Brazil through Abroad." |
| 0:15–0:30 | Tap **Probar la demo** → step 1 **Hacer** | "No sign-up: a testnet wallet is created in the browser. Step one gives me 500 test dollars — TUSD, a real Stellar asset used through its Stellar Asset Contract." |
| 0:30–0:45 | Step 2 → savings ticker moving | "I save 100. Watch the last decimals: it's earning 12.76 % a year — the yield of a tokenized Brazilian Treasury bond." |
| 0:45–1:05 | Step 3 → Cuotas tab | "Now I schedule 3 installments of 40 dollars to a café, one per minute. I only saved 100, so the third one won't fully fit — on purpose." |
| 1:05–1:35 | Plan card: Pagada, Pagada, **Parcial** | "Nobody presses anything: a keeper Worker calls `collect` every minute. Two paid. The third pays the 20 it can and is recorded as **Partial** on-chain — the contract never reverts for lack of funds, so every attempt is auditable." |
| 1:35–1:55 | Home step 5 → plan turns **Completada** | "I top up 30. The next retry charges only the missing 20, and the plan completes. Cancel is one tap, and since savings are never locked, nothing needs refunding." |
| 1:55–2:30 | PIX tab: key, quote, confirm → 4 steps, **PIX enviado** | "Now cash out the rest to PIX. Same API as Abroad: quote, order, then two on-chain legs — withdraw from savings, send USDC with the order memo. Abroad pays the PIX. If the bank rejects a key — here's one with 'falla' — the money is refunded on-chain." |
| 2:30–2:50 | Terminal: `scripts/deploy.sh`, `ctg status`, `docs/COSTS.md` | "Deployed and wired with Caatinga, reproducible scripts, measured fees: a collect costs about 0.015 XLM, a full year of monthly installments under ten cents." |

**Shots to have ready:** `npx ctg status --network testnet`, one `stellar.expert` tx of a partial
`collect` (the `partial` event), `docs/COSTS.md` table.
