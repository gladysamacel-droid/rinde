# Caatinga friction log — Rinde

Environment: `@caatinga/cli` 3.14.0, Stellar CLI 27.x, Rust 1.97.1, soroban-sdk 27.0.6, macOS. Testnet.

| # | Step | What happened | Impact | Workaround / proposal |
|---|---|---|---|---|
| 1 | First `ctg deploy` in a hand-made project | Failed with `CAATINGA_ARTIFACT_NOT_FOUND`: the artifacts file must exist before the first deploy | Medium | Created `{"project":"rinde","version":2,"networks":{}}` by hand. Proposal: `ctg deploy` creates it when missing |
| 2 | **Stellar Asset Contracts in config** | There is no way to declare "wrap classic asset `TUSD:G…` as a SAC" in `caatinga.config.ts`. The SAC is created with `stellar contract asset deploy` and its ID hardcoded as a constant | High for payments/RWA projects — the asset is the core of this bounty | `scripts/setup-asset.sh`. Proposal: an `assets: { tusd: { code, issuer } }` section that deploys/resolves the SAC and exposes `${assets.tusd.contractId}` |
| 3 | `postDeploy` on a contract outside `contracts` | Stocking the faucet = `transfer`/`mint` on the TUSD SAC. The SAC isn't a configured contract, so the hook can't target it | Medium | Done in `scripts/deploy.sh` with `stellar contract invoke`. Fixed by #2 |
| 4 | **`ctg estimate` only covers deploys** | `ctg estimate deploy <contract>` works (advisory), but there's no `ctg estimate invoke <contract>.<method>`. The bounty asks for transaction cost estimates with `ctg estimate`, and the costs that matter to users are invokes | High for this bounty | Measured real fees with `stellar tx fetch fee` inside `scripts/pay-e2e.sh` → `docs/costs-run.csv`. Proposal: `ctg estimate invoke` that simulates and prints resource + inclusion + rent split |
| 5 | **Rent after deploy** | The first user to touch the contract paid **8.96 XLM** for one deposit: `extend_ttl` on the instance also extends the WASM code entry (`docs/costs-run-before-extend.csv`) | High (surprising UX cost) | `stellar contract extend --ledgers-to-extend 518400` in `scripts/deploy.sh`. Proposal: `ctg deploy --prepay-rent <days>` or a `ctg extend` command |
| 6 | Payment with memo (CLI) | Anchor/off-ramp flows (Abroad) need a payment with a text memo. `stellar tx new payment` has no `--memo`, and `stellar tx edit` opens an editor | Medium | `scripts/pay-memo.mjs` with the JS SDK |
| 7 | `ctg status` without a frontend | Prints an 8-line bindings warning per contract | Low (noise) | Filtered `⚠` lines when saving `docs/ctg-status-testnet.txt` |
| 8 | Same WASM, two instances | `rinde` and `rinde_usdc` share `path`/`wasm` (different token args). Works well: artifacts track each instance; `ctg build` builds once per entry | Positive / low | — |
| 9 | `ctg deploy --force` history | Redeploying after a contract change keeps the previous IDs under `history` with reason `force-redeploy` | Positive | Good for auditing which ID was live when |
| 11 | **Vec constructor args** | `deployArgs` values must be `string \| number \| boolean`. An array (`names: [...]`) fails with `CAATINGA_INVALID_CONFIG ... Invalid input` and no hint about which types are allowed | Medium | Pass `JSON.stringify([...])`: the Stellar CLI parses JSON for `Vec` args. Proposal: accept arrays/objects and serialize them, or say the allowed types in the hint |
| 12 | **Option args** | An `Option<Address>` constructor arg must be passed as a JSON string (`'"C…"'`). A bare contract id fails with `Invalid JSON in argument 'blend_pool'`. Same root cause as #11 | Low | `JSON.stringify(BLEND_POOL)`. Proposal: serialize by the contract spec's type |
| 10 | Frontend reads artifacts | The Vite app and the Worker import `caatinga.artifacts.json` directly, so a redeploy needs no ID copy-paste | Positive | Worth documenting as a pattern |

Reference deployment: [docs/ctg-status-testnet.txt](docs/ctg-status-testnet.txt).
