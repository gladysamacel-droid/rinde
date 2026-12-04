// Classic TUSD payment with a text memo (the Abroad order reference). The stellar CLI can't set a memo
// on a payment yet (see FRICTION_LOG.md). Usage: SECRET=… node scripts/pay-memo.mjs <to> <amount> <issuer> <memo>
import { createRequire } from "node:module";
const require = createRequire(new URL("../api/package.json", import.meta.url));
const S = require("@stellar/stellar-sdk");
const [to, amount, issuer, memo] = process.argv.slice(2);
const kp = S.Keypair.fromSecret(process.env.SECRET);
const h = new S.Horizon.Server("https://horizon-testnet.stellar.org");
const acct = await h.loadAccount(kp.publicKey());
const tx = new S.TransactionBuilder(acct, { fee: "10000", networkPassphrase: S.Networks.TESTNET })
  .addOperation(S.Operation.payment({ destination: to, asset: new S.Asset("TUSD", issuer), amount: Number(amount).toFixed(7) }))
  .addMemo(S.Memo.text(memo)).setTimeout(60).build();
tx.sign(kp);
const r = await h.submitTransaction(tx);
console.log(r.hash);
