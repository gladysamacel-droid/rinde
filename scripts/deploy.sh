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
npx ctg status --network testnet
# Pay the contracts' 30-day rent up front so the first user isn't charged for it (see docs/COSTS.md).
for c in rinde rinde_usdc faucet; do
  ID=$(node -e "console.log(require('./caatinga.artifacts.json').networks.testnet.contracts.$c.contractId)")
  stellar contract extend --id "$ID" --ledgers-to-extend 518400 --source rinde-admin --network testnet
done
