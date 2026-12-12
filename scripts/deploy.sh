#!/usr/bin/env bash
# Build, test, deploy and wire everything with Caatinga, then stock the faucet. Stops on first error.
set -euo pipefail
cd "$(dirname "$0")/.."
cargo test
npx ctg build
# Top up the admin's TUSD (the issuer is the SAC admin): pays the yield reserve that postDeploy funds
TUSD0=$(node -e "const s=require('fs').readFileSync('caatinga.config.ts','utf8');console.log(s.match(/TUSD_SAC = \"(\w+)\"/)[1])")
stellar contract invoke --id "$TUSD0" --source rinde-issuer --network testnet -- \
  mint --to "$(stellar keys address rinde-admin)" --amount 3000000000000 >/dev/null
npx ctg deploy --network testnet --source rinde-admin "$@"   # pass --force to redeploy
npx ctg wire --network testnet --source rinde-admin
TUSD=$(node -e "const s=require('fs').readFileSync('caatinga.config.ts','utf8');console.log(s.match(/TUSD_SAC = \"(\w+)\"/)[1])")
FAUCET=$(node -e "console.log(require('./caatinga.artifacts.json').networks.testnet.contracts.faucet.contractId)")
# Mint 500,000 TUSD straight into the faucet (the issuer is the SAC admin) — 1,000 claims
stellar contract invoke --id "$TUSD" --source rinde-issuer --network testnet -- \
  mint --to "$FAUCET" --amount 5000000000000
# Blend market: reserve for the rate-tracking strategies + stock the Blend-USDC faucet from the admin.
# (Admin gets Blend testnet USDC from Blend's faucet BLND → Comet swap; see docs/BLEND.md.)
BUSDC=CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU
RB=$(node -e "console.log(require('./caatinga.artifacts.json').networks.testnet.contracts.rinde_blend.contractId)")
FB=$(node -e "console.log(require('./caatinga.artifacts.json').networks.testnet.contracts.faucet_blend.contractId)")
stellar contract invoke --id "$RB" --source rinde-admin --network testnet -- \
  fund_reserve --from "$(stellar keys address rinde-admin)" --amount "${BLEND_RESERVE:-1000000000}"
stellar contract invoke --id "$BUSDC" --source rinde-admin --network testnet -- \
  transfer --from "$(stellar keys address rinde-admin)" --to "$FB" --amount "${BLEND_FAUCET:-9000000000}"
npx ctg status --network testnet
npx ctg smoke --network testnet --source rinde-admin   # read-only checks from caatinga.config.ts
# Pay the contracts' 30-day rent up front so the first user isn't charged for it (see docs/COSTS.md).
for c in yield_feed rinde rinde_usdc rinde_blend faucet faucet_blend; do
  ID=$(node -e "console.log(require('./caatinga.artifacts.json').networks.testnet.contracts.$c.contractId)")
  stellar contract extend --id "$ID" --ledgers-to-extend 518400 --source rinde-admin --network testnet
done
# Relay the current Etherfuse/Blend quotes into yield_feed and sync every market (needs the Worker deployed).
curl -fsS -X POST "${RINDE_API:-https://rinde-api.rinde-api.workers.dev}/rates" >/dev/null && echo "quotes relayed" || echo "deploy the Worker (api/) and POST /rates to relay quotes"
