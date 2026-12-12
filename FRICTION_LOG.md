# Caatinga friction log — Rinde

Every problem we hit with Caatinga while building Rinde: bugs, missing features, documentation
gaps, and slow or noisy steps. Each row is something that happened in this repo, with the error
text we saw, what it cost us, and how we got around it.

**Environment:**
- `@caatinga/cli` and `@caatinga/core` 3.14.0. `ctg doctor` later reported that 3.14.2 was `latest`.
- Stellar CLI 27.1.0, Rust 1.97.1, soroban-sdk 27.0.6, `@stellar/stellar-sdk` 17.5.0, Node 26.3.1, macOS. Network: testnet.
- Project shape: 6 contract entries (`yield_feed`, `rinde`, `rinde_usdc`, `rinde_blend`, `faucet`,
  `faucet_blend`). Three of them share one WASM. There is one classic asset (TUSD) with its Stellar
  Asset Contract (SAC), plus cross-contract calls into Blend.

**Severity:**
- **High:** blocked a bounty requirement or cost real time or money.
- **Medium:** needed a workaround.
- **Low:** noise or papercut.
- **Positive:** worked well and is worth keeping.

## Summary

| Severity | Count | Items |
|---|---|---|
| High | 5 | #2 no SAC/asset support, #4 `estimate` can't price invokes, #5 rent charged to the first user, #13 slow full redeploy, #14 partial deploy leaves mixed artifacts |
| Medium | 8 | #1, #3, #6, #11, #15, #16, #17, #22 |
| Low | 6 | #7, #12, #18, #19, #20, #23 |
| Positive | 4 | #8, #9, #10, #21 |

## Log

### Setup and configuration

| # | Step | What happened | Severity | Workaround / proposal |
|---|---|---|---|---|
| 1 | First `ctg deploy` in a hand-made project | Failed with `CAATINGA_ARTIFACT_NOT_FOUND`. The hint says "Run ctg init, or create the artifacts file". `ctg init` scaffolds a new project, which we didn't want; we already had contracts | Medium | Created `{"project":"rinde","version":2,"networks":{}}` by hand. Proposal: `ctg deploy` should create the file when it's missing, or offer `ctg init --artifacts-only` |
| 2 | **Stellar Asset Contracts in config** | `caatinga.config.ts` has no way to say "wrap the classic asset `TUSD:G…` as a SAC". We created the SAC with `stellar contract asset deploy` and hardcoded its ID. The same goes for Circle's and Blend's testnet USDC | **High**: the asset is the core of a payments/RWA bounty | `scripts/setup-asset.sh` plus constants. Proposal: an `assets: { tusd: { code, issuer } }` section that deploys or resolves the SAC and exposes `${assets.tusd.contractId}` |
| 3 | `postDeploy` on a contract outside `contracts` | Stocking a faucet means calling `mint`/`transfer` on a SAC. A SAC isn't a configured contract, so a `postDeploy` hook can't target it. External contracts like the Blend pool can't be targeted either | Medium | `stellar contract invoke` calls inside `scripts/deploy.sh`. Proposal: allow `{ contract: "<C… id or asset alias>", method, args }` in hooks, which #2 would also fix |
| 11 | **Vec constructor args** | `deployArgs` values must be `string \| number \| boolean` (`DeployArgValueSchema`). An array (`names: [...]`) fails with `CAATINGA_INVALID_CONFIG … deployArgs.names: Invalid input`. The hint doesn't say which types are allowed, and the docs don't either; we found it in `@caatinga/core/dist` | Medium | `JSON.stringify([...])`, because the Stellar CLI parses JSON for `Vec` args. Proposal: accept arrays and objects and serialize them using the contract spec, or list the allowed types in the hint |
| 12 | **Option args** | An `Option<Address>` arg passed as a bare contract ID failed deep inside the CLI: `Invalid JSON in argument 'blend_pool'`. It must be `'"C…"'`. Same root cause as #11 | Low | `JSON.stringify(BLEND_POOL)`. Proposal: serialize using the spec type |
| 15 | `dependsOn` for `${contracts.x.contractId}` | Referencing another contract in `deployArgs` requires listing it in `dependsOn`. We found the placeholder syntax and that rule by reading `@caatinga/core` (`CONTRACT_ID_PLACEHOLDER_SOURCE`, `validateContractGraph`) | Medium (docs) | Added `dependsOn: ["yield_feed"]`. Proposal: infer `dependsOn` from placeholders, and document the placeholder grammar on one page |

### Deploy and operations

| # | Step | What happened | Severity | Workaround / proposal |
|---|---|---|---|---|
| 5 | **Rent after deploy** | The first user to touch the contract paid **8.96 XLM** for one deposit (`docs/costs-run-before-extend.csv`). `extend_ttl` on the instance also extends the WASM code entry, and `ctg deploy` leaves both near the minimum TTL. Related upstream issue: Dione-b/caatinga#359 | **High**: surprising cost to users | `stellar contract extend --ledgers-to-extend 518400` for every contract in `scripts/deploy.sh`. Proposal: `ctg deploy --prepay-rent <days>` or `ctg extend` |
| 13 | **Slow full redeploy** | `scripts/deploy.sh --force` (6 contracts) ran for **more than 10 minutes** and hit our 600 s tool timeout. Most of that time is `ctg deploy --force`, which deploys entries one after another; the three entries sharing a WASM still go through upload, simulate and submit each time. `ctg build` itself is fast (3 s) | **High**: slow iteration on every contract change | Ran it in the background. Proposal: deploy independent entries in parallel, and `--only <name>` / `--changed` to redeploy just what changed |
| 14 | **Partial deploy leaves mixed artifacts** | In a `--force` run, `rinde` and `rinde_usdc` were redeployed, then `rinde_blend` failed (#12). The artifacts file ended up half-new and half-old, and `postDeploy` (`fund_reserve`) didn't run for the new contracts. We had to work out what had already happened | **High** | Re-ran without `--force` so it deployed only the missing entry. Proposal: validate every entry's args (dry-run or simulate) before the first submit; then either all-or-nothing, or a clear "resume from <entry>" message |
| 16 | `postDeploy` runs on every deploy | Hooks aren't run-once: `fund_reserve` adds 100k TUSD to the reserve on every deploy. Funding the Blend market's reserve also needed a different token, which hooks can't express | Medium | Moved the non-idempotent steps into `scripts/deploy.sh` with env overrides (`BLEND_RESERVE`, `BLEND_FAUCET`). Proposal: a `once: true` flag per hook, recorded in artifacts |
| 6 | Payment with memo (Stellar CLI, not Caatinga) | Anchor/off-ramp flows (Abroad) need a payment with a text memo. `stellar tx new payment` has no `--memo` | Medium | `scripts/pay-memo.mjs` with the JS SDK. A `ctg pay --memo` would cover payments projects |

### Cost estimation (`ctg estimate`)

| # | Step | What happened | Severity | Workaround / proposal |
|---|---|---|---|---|
| 4 | **`ctg estimate` only covers deploys** | `ctg estimate` has only `deploy` and `verify` (ZK). There is no `ctg estimate invoke <contract>.<method>`. The bounty asks for transaction cost estimates with `ctg estimate`, and for users the costs that matter are invokes: deposit, `create_plan`, `collect`, `switch` | **High** for this bounty | `ctg estimate deploy` for every contract (in `docs/COSTS.md`). Measured real invoke fees with `stellar tx fetch fee` in `scripts/pay-e2e.sh` → `docs/costs-run.csv`. Proposal: `ctg estimate invoke` that simulates and splits inclusion, resource and rent fees |
| 17 | `ctg estimate deploy` doesn't break out rent | It estimates `rinde` at 1,347,242 stroops and `rinde_blend` at 1,691,552 (same WASM, different constructor args), which is useful. It doesn't show the rent / TTL part on its own line, and that's exactly what hit us in #5 | Medium | Documented rent separately in `docs/COSTS.md`. Proposal: print `rent (N days)` as its own line |

### Diagnostics and output

| # | Step | What happened | Severity | Workaround / proposal |
|---|---|---|---|---|
| 7 | `ctg status` / `ctg doctor` without a frontend | They print the same 6-line "Add a frontend section…" block for every contract (18+ lines for us). Our app reads `caatinga.artifacts.json` directly, so it doesn't use generated bindings | Low (noise) | Filtered the `⚠` lines when saving `docs/ctg-status-testnet.txt`. Proposal: one line, or `frontend: false` to opt out |
| 18 | `ctg doctor` false warning | For entries whose name isn't the crate name (`rinde_blend` → crate `rinde`, `faucet_blend` → crate `faucet`) it prints `(not found in contracts/rinde/Cargo.toml)`, even though `path` points at the right crate and the build works | Low | Ignored it. Proposal: resolve the crate from `path`, not from the entry name |
| 19 | Version and SDK warnings | `doctor` warns `STELLAR_SDK_UNTESTED_VERSION: @stellar/stellar-sdk 17.5.0 is newer than the last-tested 16.0.1`, and that 3.14.2 is out while we pinned 3.14.0. Nothing broke, but there's no changelog link to judge the risk | Low | Kept 3.14.0, which is what the bounty was built against |
| 20 | `ctg status` BINDINGS column | It always shows `unknown` when no frontend is configured, which reads like an error | Low | — |
| 22 | **`ctg invoke` hides the transaction hash** | It prints `✔ Invoke complete` and the return value, but not the tx hash or the fee charged. We moved our e2e scripts to `ctg invoke` and could no longer log per-transaction costs | Medium | `scripts/lib-ctg.sh` reads the signer's latest transaction from Horizon after each call, then `stellar tx fetch fee`. Proposal: print the hash (and fee) like the Stellar CLI, or `--json` output |
| 23 | `ctg invoke` / `ctg read` swallow contract args | `ctg invoke faucet.claim --network testnet --source k --to G…` fails with `error: unknown option '--to'`: Caatinga parses the contract's named args as its own flags. The help says args are "forwarded to Stellar CLI" but doesn't mention the `--` separator | Low (docs) | `ctg invoke faucet.claim --network testnet --source k -- --to G…`. Proposal: document `--`, or stop option parsing after `<target>` |

### What worked well

| # | What | Why it helped |
|---|---|---|
| 8 | Same WASM, several instances | `rinde`, `rinde_usdc` and `rinde_blend` share `path`/`wasm` with different args. The artifacts track each instance separately |
| 9 | `--force` history | Redeploys keep the previous IDs under `history` with reason `force-redeploy`, which is good for auditing which ID was live when |
| 10 | Apps read the artifacts file | The Vite app and the Worker import `caatinga.artifacts.json`, so a redeploy needs no copy-pasting of IDs |
| 21 | `${contracts.x.contractId}` + `dependsOn` | Once configured, the deploy order (`yield_feed` first) and the ID injection into three markets worked on the first try |

Reference deployment: [docs/ctg-status-testnet.txt](docs/ctg-status-testnet.txt) · costs: [docs/COSTS.md](docs/COSTS.md)
