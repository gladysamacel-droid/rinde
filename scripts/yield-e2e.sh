#!/usr/bin/env bash
# End-to-end yield run on Stellar testnet: both adapters, feed and on-chain best. Stops at first error.
#
#   fresh saver → Blend-testnet-USDC trustline → faucet_blend 50 USDC → deposit 20 (default strategy:
#   Blend adapter → tokens go INTO the Blend v2 testnet pool) → check Rinde's bToken position in the pool
#   → yield_feed quotes (relayed from Etherfuse + Blend) → rinde_blend.sync() → best()
#   → switch to Etherfuse TESOURO (tokens come OUT of the pool) → switch_best (back into the pool)
#   → plan of 1 installment paid by collect straight from the pool → withdraw the rest.
#
# Every transaction's fee is appended to docs/costs-yield.csv (stroops).
set -euo pipefail
cd "$(dirname "$0")/.."

NET=testnet
ART=caatinga.artifacts.json
c() { node -e "console.log(require('./$ART').networks.$NET.contracts.$1.contractId)"; }
RB=$(c rinde_blend); FB=$(c faucet_blend); FEED=$(c yield_feed)
POOL=CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF
BUSDC_ISSUER=GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56
TS=$(date +%s); SAVER=yield-saver-$TS; SHOP=yield-shop-$TS
CSV=docs/costs-yield.csv
[ -f "$CSV" ] || echo "method,tx,fee,resource_fee,non_refundable,refundable_rent" > "$CSV"

fee_of() { stellar tx fetch fee --hash "$1" --network $NET --output json 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.charged.fee+','+j.charged.resource_fee+','+j.charged.non_refundable_resource_fee+','+j.charged.refundable_resource_fee)})"; }
inv() {
  local label=$1 src=$2 id=$3; shift 4
  local out hash
  out=$(stellar contract invoke --id "$id" --source "$src" --network $NET -- "$@" 2>&1) || { echo "✖ $label failed:" >&2; echo "$out" >&2; exit 1; }
  hash=$(echo "$out" | grep -oE 'Signing transaction: [0-9a-f]{64}' | tail -1 | awk '{print $3}')
  if [ -n "$hash" ]; then echo "$label,$hash,$(fee_of "$hash")" >> "$CSV"; fi
  echo "$out" | grep -vE '^(ℹ️|🌎|✅|🔗|⚠️)' | tail -1
}
rd() { stellar contract invoke --id "$1" --source rinde-admin --network $NET --send=no -- "${@:2}" 2>/dev/null; }

echo "▸ accounts"
for k in $SAVER $SHOP; do
  stellar keys generate $k --network $NET --fund >/dev/null
  stellar tx new change-trust --source $k --line USDC:$BUSDC_ISSUER --network $NET >/dev/null
done
A=$(stellar keys address $SAVER); S=$(stellar keys address $SHOP)

R=$(inv faucet_blend.claim $SAVER $FB -- claim --to $A)
echo "▸ faucet 50 Blend-testnet USDC:  $R"
R=$(inv rinde_blend.deposit_blend $SAVER $RB -- deposit --user $A --amount 200000000)
echo "▸ deposit 20 (Blend adapter):     $R"
echo "  Rinde position in Blend pool:   $(rd $POOL get_positions --address $RB)"
echo "▸ feed quotes (relayed):          BLEND_USDC=$(rd $FEED quote --sym BLEND_USDC)  TESOURO=$(rd $FEED quote --sym TESOURO)"
R=$(inv rinde_blend.sync $SAVER $RB -- sync)
echo "▸ sync (reads feed cross-contract): $R"
echo "▸ best():                         $(rd $RB best)"
R=$(inv rinde_blend.switch_out $SAVER $RB -- switch --user $A --to 3)
echo "▸ switch → Etherfuse TESOURO:     $R"
echo "  strategy_of:                    $(rd $RB strategy_of --user $A)"
R=$(inv rinde_blend.switch_best $SAVER $RB -- switch_best --user $A)
echo "▸ switch_best:                    $R"
echo "  Rinde position in Blend pool:   $(rd $POOL get_positions --address $RB)"
NOW=$(date +%s)
R=$(inv rinde_blend.create_plan $SAVER $RB -- create_plan --payer $A --payee $S --amount 50000000 --period_secs 60 --count 1 --first_due $NOW --memo rent)
echo "▸ plan 1 × 5 USDC to shop:        id $R"
sleep 6
ID=$(( $(rd $RB plans_count) - 1 ))
OUT=$(stellar contract invoke --id $RB --source $SAVER --network $NET -- collect --id $ID 2>&1) || { echo "$OUT" | grep -q "#7" && echo "  (keeper already collected)" || { echo "$OUT"; exit 1; }; }
echo "▸ collect paid from the pool:     plan $(rd $RB plan --id $ID | python3 -c 'import json,sys; p=json.load(sys.stdin); print(p["status"], "paid", p["total_paid"])')"
V=$(rd $RB savings --user $A | python3 -c 'import json,sys; print(json.load(sys.stdin)["value"])')
echo "▸ withdraw $V:                    $(inv rinde_blend.withdraw_blend $SAVER $RB -- withdraw --user $A --amount $V --to $A)"
echo "  savings after:                  $(rd $RB savings --user $A)"
echo "✔ yield e2e done — fees in $CSV"
