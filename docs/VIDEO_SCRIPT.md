# Demo video script (≤ 3 min)

Record at https://rinde.jairoamayac.workers.dev on a phone-sized window. Start a fresh demo
(More → log out) so every step runs live. Total ≈ 2:50.

| Time | Screen | Say |
|---|---|---|
| 0:00–0:15 | Onboarding slides | "A Venezuelan in São Paulo keeps savings in dollars but pays rent in reais by PIX, by hand, every month. Rinde turns that into a standing order: dollars that earn until the due date, delivered as PIX through Abroad." |
| 0:15–0:30 | Tap **Probar la demo** → step 1 **Hacer** | "No sign-up: a testnet wallet is created in the browser. Step one gives me 500 test dollars — TUSD, a real Stellar asset used through its Stellar Asset Contract." |
| 0:30–0:45 | BLEND market → yield card → **Mover a la mejor** | "I save and choose where it earns. Two adapters sit behind one interface. Blend is real: my USDC goes into Blend's testnet lending pool. Etherfuse's real bond rate is relayed into an on-chain feed that the contract reads; on testnet the bond itself is simulated, and the app says so. The contract picks the best on-chain, and one tap moves me there." |
| 0:45–1:05 | Step 3 → Cuotas tab | "Now I schedule Ana's rent: 3 installments of 40 dollars to her PIX key, one per minute. Only a hash of the key goes on-chain. I only saved 100, so the third won't fully fit — on purpose." |
| 1:05–1:35 | Plan card: Pagada, Pagada, **Parcial** | "Nobody presses anything: a keeper calls `collect` every minute, and each payment leaves as a PIX in reais — here, R$ 216. The third pays the 20 it can: **Partial** on-chain, and a partial PIX. The contract never reverts for lack of funds, so every attempt is auditable." |
| 1:35–1:55 | Home step 5 → plan turns **Completada** | "I top up 30. The next retry charges only the missing 20, and the plan completes. Cancel is one tap, and since savings are never locked, nothing needs refunding." |
| 1:55–2:30 | PIX tab: key, quote, confirm → 4 steps, **PIX enviado** | "Now cash out the rest to PIX. Same API as Abroad: quote, order, then two on-chain legs — withdraw from savings, send USDC with the order memo. Abroad pays the PIX. If the bank rejects a key — here's one with 'falla' — the money is refunded on-chain." |
| 2:30–2:50 | Terminal: `scripts/deploy.sh`, `ctg status`, `docs/COSTS.md` | "Deployed and wired with Caatinga, reproducible scripts, measured fees: a collect costs about 0.015 XLM, a full year of monthly installments under ten cents." |

**Shots to have ready:** `npx ctg status --network testnet`, one `stellar.expert` tx of a partial
`collect` (the `partial` event), `docs/COSTS.md` table.
