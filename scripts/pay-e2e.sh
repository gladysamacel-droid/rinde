#!/usr/bin/env bash
# End-to-end payment run on Stellar testnet. Stops at the first error (set -e + explicit checks).
#
#   fresh payer + shop accounts → TUSD trustlines → faucet 500 TUSD → deposit 100 into savings
#   → plan: 3 installments of 40 TUSD every 20 s → collect #1 (paid) → collect #2 (paid)
#   → collect #3 (PARTIAL: only ~20 left) → collect again (FAILED: nothing left, attempt recorded)
#   → top up 50 → collect (completes the remainder) → withdraw the rest to the payer.
#
# Every transaction's fee is appended to docs/costs-run.csv (stroops).
set -euo pipefail
cd "$(dirname "$0")/.."

NET=testnet
ART=caatinga.artifacts.json
RINDE=$(node -e "console.log(require('./$ART').networks.$NET.contracts.rinde.contractId)")
FAUCET=$(node -e "console.log(require('./$ART').networks.$NET.contracts.faucet.contractId)")
TUSD=$(node -e "const s=require('fs').readFileSync('caatinga.config.ts','utf8');console.log(s.match(/TUSD_SAC = \"(\w+)\"/)[1])")
ISSUER=$(stellar keys address rinde-issuer)
TS=$(date +%s)
PAYER=run-payer-$TS
SHOP=run-shop-$TS
CSV=docs/costs-run.csv
U=10000000 # 1 TUSD (7 decimals)

[ -f "$CSV" ] || echo "method,tx,fee,resource_fee,non_refundable,refundable_rent" > "$CSV"

fee_of() { stellar tx fetch fee --hash "$1" --network $NET --output json 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.charged.fee+','+j.charged.resource_fee+','+j.charged.non_refundable_resource_fee+','+j.charged.refundable_resource_fee)})"; }

# inv <label> <source> <contract> -- args...   → prints the return value, logs the fee
inv() {
  local label=$1 src=$2 id=$3; shift 4
  local out hash
  out=$(stellar contract invoke --id "$id" --source "$src" --network $NET -- "$@" 2>&1) || { echo "✖ $label failed:" >&2; echo "$out" >&2; exit 1; }
  hash=$(echo "$out" | grep -oE 'Signing transaction: [0-9a-f]{64}' | tail -1 | awk '{print $3}')
  if [ -n "$hash" ]; then echo "$label,$hash,$(fee_of "$hash")" >> "$CSV"; fi
  echo "$out" | grep -vE '^(ℹ️|🌎|✅|🔗|⚠️)' | tail -1
}
read_() { stellar contract invoke --id "$RINDE" --source rinde-admin --network $NET --send=no -- "$@" 2>/dev/null; }

echo "▸ accounts"
for k in $PAYER $SHOP; do
  stellar keys generate $k --network $NET --fund >/dev/null 2>&1
  stellar tx new change-trust --source $k --line TUSD:$ISSUER --network $NET >/dev/null 2>&1
done
P=$(stellar keys address $PAYER); S=$(stellar keys address $SHOP)
echo "  payer $P"; echo "  shop  $S"

R=$(inv faucet.claim $PAYER $FAUCET -- claim --to $P); echo "▸ faucet → $R"
R=$(inv rinde.deposit $PAYER $RINDE -- deposit --user $P --amount $((100*U))); echo "▸ deposit 100 → shares $R"
NOW=$(date +%s)
ID=$(inv rinde.create_plan $PAYER $RINDE -- create_plan --payer $P --payee $S --amount $((40*U)) --period_secs 20 --count 3 --first_due $NOW --memo '"arriendo"')
echo "▸ plan #$ID: 3 × 40 TUSD every 20 s"

# The live keeper Worker may collect the same installment first: NotDue (#7) then just means "already done".
collect() {
  local out
  if out=$(stellar contract invoke --id $RINDE --source rinde-admin --network $NET -- collect --id $ID 2>&1); then
    local h; h=$(echo "$out" | grep -oE 'Signing transaction: [0-9a-f]{64}' | tail -1 | awk '{print $3}')
    [ -n "$h" ] && echo "rinde.collect,$h,$(fee_of "$h")" >> "$CSV"
    echo "$out" | tail -1
  elif echo "$out" | grep -q 'Error(Contract, #7)'; then echo '"(keeper collected it first)"'
  else echo "✖ collect failed:" >&2; echo "$out" >&2; exit 1; fi
}
wait_due() { local d; d=$(read_ next_due --id $ID | tr -d '"'); while [ "$(date +%s)" -lt $((d + 6)) ]; do sleep 2; done; }

R=$(collect); echo "▸ #1 paid $R"
wait_due; R=$(collect); echo "▸ #2 paid $R"
wait_due; P3=$(collect); echo "▸ #3 partial: paid $P3 of $((40*U))"
PLAN=$(read_ plan --id $ID)
echo "$PLAN" | grep -qE '"last":"?\[?"?(Partial|Failed)' || { echo "✖ expected Partial/Failed, got $PLAN"; exit 1; }
echo "$PLAN" | grep -q '"next":2' || { echo "✖ expected to be on installment 3"; exit 1; }
R=$(collect); echo "▸ retry with empty savings → paid $R (attempt recorded as Failed)"
R=$(inv rinde.deposit $PAYER $RINDE -- deposit --user $P --amount $((50*U))); echo "▸ top up 50 → $R"
R=$(collect); echo "▸ retry → paid $R"
STATUS=$(read_ plan --id $ID | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.stringify(JSON.parse(d).status)))")
echo "▸ plan status $STATUS"
echo "$STATUS" | grep -q Completed || { echo "✖ plan not completed"; exit 1; }
SHOPBAL=$(stellar contract invoke --id $TUSD --source rinde-admin --network $NET --send=no -- balance --id $S | tr -d '"')
[ "$SHOPBAL" = "$((120*U))" ] || { echo "✖ shop got $SHOPBAL"; exit 1; }
echo "▸ shop received 120 TUSD ✓"
V=$(read_ savings --user $P | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>console.log(JSON.parse(d).value))")
R=$(inv rinde.withdraw $PAYER $RINDE -- withdraw --user $P --amount $V --to $P); echo "▸ withdraw remaining $V → $R"
echo "✔ end-to-end OK — fees appended to $CSV"
