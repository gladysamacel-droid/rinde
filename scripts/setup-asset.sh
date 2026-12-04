#!/usr/bin/env bash
# One-time testnet setup: demo identities, the TUSD classic asset and its Stellar Asset Contract.
# Prints the SAC id to paste as TUSD_SAC in caatinga.config.ts. Safe to re-run (skips what exists).
set -euo pipefail
NET=testnet
for k in rinde-admin rinde-issuer; do
  stellar keys address $k >/dev/null 2>&1 || stellar keys generate $k --network $NET --fund
done
ISS=$(stellar keys address rinde-issuer)
stellar tx new change-trust --source rinde-admin --line TUSD:$ISS --network $NET >/dev/null
# 1,000,000 TUSD to the admin (amount in stroops)
stellar tx new payment --source rinde-issuer --destination "$(stellar keys address rinde-admin)" \
  --asset TUSD:$ISS --amount 10000000000000 --network $NET >/dev/null
stellar contract asset deploy --asset TUSD:$ISS --source rinde-admin --network $NET 2>/dev/null \
  || stellar contract id asset --asset TUSD:$ISS --network $NET
