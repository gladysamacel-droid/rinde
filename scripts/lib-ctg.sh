# Shared helpers for the e2e scripts: every call to a contract configured in caatinga.config.ts goes
# through Caatinga (`ctg invoke` / `ctg read`). Contracts Caatinga doesn't manage (the Blend pool,
# SACs) use the Stellar CLI — see FRICTION_LOG #2/#3.
# `ctg invoke` doesn't print the transaction hash (FRICTION_LOG #22), so the fee is read back from
# Horizon: the signer's latest transaction after the call.
HORIZON=https://horizon-testnet.stellar.org
name_of() { node -e "const c=require('./caatinga.artifacts.json').networks['$NET'].contracts;const e=Object.entries(c).find(([,v])=>v.contractId==='$1');console.log(e?e[0]:'')"; }
last_tx() { curl -s -m 20 "$HORIZON/accounts/$1/transactions?order=desc&limit=1" | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{try{console.log(JSON.parse(d)._embedded.records[0].hash)}catch{console.log('')}})"; }
fee_of() { stellar tx fetch fee --hash "$1" --network $NET --output json 2>/dev/null | node -e "let d='';process.stdin.on('data',c=>d+=c).on('end',()=>{const j=JSON.parse(d);console.log(j.charged.fee+','+j.charged.resource_fee+','+j.charged.non_refundable_resource_fee+','+j.charged.refundable_resource_fee)})"; }
ctg_val() { python3 -c '
import sys,re
v=""
for l in sys.stdin:
    l=l.rstrip("\n")
    m=re.search(r" = (.+)$", l)
    if m and "Event" in l: v=m.group(1)
    elif l.startswith("\u2139 ") and not re.match("\u2139 (Network|Contract|Method):", l): v=l[2:]
print(v)'; }

# inv <label> <source> <contract-id> -- method args...   → prints the return value, logs the fee to $CSV
inv() {
  local label=$1 src=$2 id=$3; shift 4
  local name out addr before hash i
  name=$(name_of "$id"); [ -n "$name" ] || { echo "✖ $id is not a Caatinga contract" >&2; exit 1; }
  addr=$(stellar keys address "$src"); before=$(last_tx "$addr")
  local method=$1; shift
  out=$(npx ctg invoke "$name.$method" --network $NET --source "$src" --no-resolve-aliases -- "$@" 2>&1) || { echo "✖ $label failed (ctg invoke $name.$method):" >&2; echo "$out" >&2; return 1; }
  for i in 1 2 3 4 5 6 7 8 9 10; do hash=$(last_tx "$addr"); [ -n "$hash" ] && [ "$hash" != "$before" ] && break; sleep 1; done
  if [ -n "$hash" ] && [ "$hash" != "$before" ]; then echo "$label,$hash,$(fee_of "$hash")" >> "$CSV"; fi
  echo "$out" | ctg_val
}
# rdc <contract-id> method args...   → read-only simulation through `ctg read`
rdc() { local name; name=$(name_of "$1"); npx ctg read "$name.$2" --network $NET --source rinde-admin --no-resolve-aliases -- "${@:3}" 2>/dev/null | ctg_val; }
