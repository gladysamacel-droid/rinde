#!/usr/bin/env bash
# PIX off-ramp, Abroad flow, end to end on testnet. Stops at the first error.
#   1. quote (reverse: how many BRL for N TUSD)      POST /quote/reverse
#   2. accept with the PIX key                       POST /transaction → depositAddress + memo
#   3. rinde.withdraw savings → payer wallet          (Soroban)
#   4. payment TUSD + memo → Abroad deposit address   (classic)
#   5. poll status until final                        GET /transaction/:id
# Usage: scripts/offramp-pix.sh <identity> <amount TUSD> <pix key>
#   a PIX key containing "falla" makes the simulated bank reject it → on-chain refund (REFUNDED)
set -euo pipefail
cd "$(dirname "$0")/.."
WHO=${1:?identity}; AMT=${2:?amount}; KEY=${3:?pix key}
API=${API:-https://rinde-api.jairoamayac.workers.dev}
NET=testnet
RINDE=$(node -e "console.log(require('./caatinga.artifacts.json').networks.$NET.contracts.rinde.contractId)")
ISSUER=$(stellar keys address rinde-issuer)
ME=$(stellar keys address "$WHO")
j() { node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const o=JSON.parse(d);if(o.code&&o.reason){console.error('✖ '+o.code+': '+o.reason);process.exit(1)};console.log($1)})"; }

Q=$(curl -sf -X POST "$API/quote/reverse" -H content-type:application/json \
  -d "{\"source_amount\":$AMT,\"crypto_currency\":\"USDC\",\"network\":\"STELLAR\",\"payment_method\":\"PIX\",\"target_currency\":\"BRL\"}")
QID=$(echo "$Q" | j o.quote_id); BRL=$(echo "$Q" | j o.target_amount)
echo "▸ quote $QID: $AMT TUSD → R\$ $BRL"
T=$(curl -sf -X POST "$API/transaction" -H content-type:application/json -d "{\"quote_id\":\"$QID\",\"user_id\":\"$ME\",\"account_number\":\"$KEY\"}")
TID=$(echo "$T" | j o.id); DEP=$(echo "$T" | j o.payment_context.depositAddress); MEMO=$(echo "$T" | j o.payment_context.memo)
echo "▸ order $TID → send to $DEP memo $MEMO"
STROOPS=$(node -e "console.log(Math.round($AMT*1e7))")
stellar contract invoke --id "$RINDE" --source "$WHO" --network $NET -- withdraw --user "$ME" --amount "$STROOPS" --to "$ME" >/dev/null
echo "▸ withdrew $AMT TUSD from savings"
SECRET=$(stellar keys show "$WHO") node scripts/pay-memo.mjs "$DEP" "$AMT" "$ISSUER" "$MEMO" >/dev/null \
  || { echo "✖ payment to Abroad failed — funds are in $ME's wallet, re-run step 4 or deposit them back"; exit 1; }
echo "▸ sent to Abroad"
for i in $(seq 1 30); do
  S=$(curl -sf "$API/transaction/$TID"); ST=$(echo "$S" | j o.status)
  echo "  · $ST"
  case $ST in PAYMENT_COMPLETED|REFUNDED|EXPIRED) echo "$S" | j "JSON.stringify(o.history,null,1)"; exit 0;; esac
  sleep 3
done
echo "✖ no final status"; exit 1
