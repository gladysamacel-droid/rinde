/*
  rinde-api — one Worker, two jobs:

  1) Keeper (cron, every minute): calls rinde.collect(id) for every active plan whose installment is
     due. collect is permissionless; this key only pays fees.

  2) PIX off-ramp, Abroad-compatible. Abroad (api.abroad.finance) pays out USDC→BRL over PIX, but it
     is production-only with no sandbox, and this bounty forbids real funds. So this Worker mirrors
     Abroad's documented API on testnet — same routes, fields and status names — and settles
     against a testnet deposit account. Pointing the app at the real Abroad is a base-URL + API-key
     change (see docs/ABROAD.md).

     POST /quote              {amount, crypto_currency, network, payment_method:"PIX", target_currency:"BRL"}
     POST /quote/reverse      {source_amount, ...}
     POST /transaction        {quote_id, user_id, account_number}  → payment_context {depositAddress, memo, amount}
     GET  /transaction/:id    → status AWAITING_PAYMENT | PROCESSING | PAYMENT_COMPLETED | PAYMENT_FAILED
                                 | WRONG_AMOUNT | EXPIRED | REFUNDED (failures are refunded on-chain)

     Simulated PIX rail: a PIX key containing "falla"/"fail" is rejected by the "bank", which
     triggers an automatic on-chain refund — that's the failed-payment path for the demo.

  3) Rate oracle (every 10 min): reads the live rates of the real yield sources and writes them to
     rinde.set_rates / rinde_usdc.set_rates. GET /rates shows them.
       Etherfuse USTRY / CETES / TESOURO  ← api.etherfuse.com/lookup/tokens/cost (current_basis_points, public)
       Blend USDC (mainnet pool)           ← yields.llama.fi pool ecf788e3-… (apy)
*/
import {
  Account, Asset, Contract, Keypair, Memo, Networks, Operation, TransactionBuilder, nativeToScVal, rpc, scValToNative, xdr,
} from "@stellar/stellar-sdk";
import artifacts from "../../caatinga.artifacts.json";

interface Env {
  RPC_URL: string; HORIZON: string; TUSD_ISSUER: string; BRL_PER_USD: string;
  KEEPER_SECRET: string; ABROAD_SECRET: string; TX: KVNamespace;
}

const NET = Networks.TESTNET;
const RINDE = artifacts.networks.testnet.contracts.rinde.contractId;
const RINDE_USDC = artifacts.networks.testnet.contracts.rinde_usdc.contractId;
const FEE_BPS = 50;          // 0.5 %
const FEE_FIXED = 0.1;       // + 0.10 USD
const QUOTE_TTL = 10 * 60_000;

const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "content-type,x-api-key", "access-control-allow-methods": "GET,POST,OPTIONS" };
const json = (d: unknown, status = 200) => Response.json(d, { status, headers: cors });
const err = (code: string, reason: string, status = 400, retryable = false) => json({ code, reason, retryable }, status);
const r7 = (n: number) => Math.round(n * 1e7) / 1e7;

type Quote = { quote_id: string; value: number; brl: number; fee: number; expiration_time: number; asset: string };
type Status = "AWAITING_PAYMENT" | "PROCESSING" | "PAYMENT_COMPLETED" | "PAYMENT_FAILED" | "WRONG_AMOUNT" | "EXPIRED" | "REFUNDED";
type Tx = {
  id: string; quote: Quote; user_id: string; account_number: string; reference: string; status: Status;
  created: number; paid_hash?: string; from?: string; received?: number; refund_hash?: string;
  pix_e2e?: string; history: { status: Status; at: number; note?: string }[];
};

// ---------------- rate oracle ----------------
// Same order as the strategies in caatinga.config.ts.
const SOURCES = [
  { name: "Etherfuse USTRY", src: "etherfuse", symbol: "USTRY" },
  { name: "Etherfuse CETES", src: "etherfuse", symbol: "CETES" },
  { name: "Etherfuse TESOURO", src: "etherfuse", symbol: "TESOURO" },
  { name: "Blend USDC", src: "blend", pool: "ecf788e3-d2ef-4fdd-9ece-8a2d96226ddf" },
] as const;

async function liveRates(): Promise<{ name: string; bps: number; source: string }[]> {
  const [ef, ll] = await Promise.all([
    fetch("https://api.etherfuse.com/lookup/tokens/cost").then((r) => r.json() as Promise<Record<string, { current_basis_points: number }>>),
    fetch("https://yields.llama.fi/pools").then((r) => r.json() as Promise<{ data: { pool: string; apy: number }[] }>),
  ]);
  return SOURCES.map((s) => s.src === "etherfuse"
    ? { name: s.name, bps: Math.round(ef[s.symbol].current_basis_points), source: "api.etherfuse.com/lookup/tokens/cost" }
    : { name: s.name, bps: Math.round(ll.data.find((p) => p.pool === s.pool)!.apy * 100), source: "yields.llama.fi (Blend v2 mainnet pool)" });
}

async function syncRates(env: Env) {
  const server = new rpc.Server(env.RPC_URL);
  const kp = Keypair.fromSecret(env.KEEPER_SECRET);
  const rates = await liveRates();
  if (rates.some((r) => !Number.isFinite(r.bps) || r.bps < 0 || r.bps > 5000)) throw new Error("rate out of range " + JSON.stringify(rates));
  const arg = nativeToScVal(rates.map((r) => nativeToScVal(r.bps, { type: "u32" })));
  const out: Record<string, string> = {};
  for (const id of [RINDE, RINDE_USDC]) {
    const cur = scValToNative((await server.simulateTransaction(new TransactionBuilder(new Account(kp.publicKey(), "0"), { fee: "100", networkPassphrase: NET })
      .addOperation(new Contract(id).call("strategies")).setTimeout(30).build()) as rpc.Api.SimulateTransactionSuccessResponse).result!.retval) as { rate_bps: number }[];
    if (cur.every((c, i) => c.rate_bps === rates[i].bps)) { out[id] = "unchanged"; continue; }
    let tx = new TransactionBuilder(await server.getAccount(kp.publicKey()), { fee: "1000000", networkPassphrase: NET })
      .addOperation(new Contract(id).call("set_rates", xdr.ScVal.scvVec(arg.vec()!))).setTimeout(60).build();
    tx = await server.prepareTransaction(tx);
    tx.sign(kp);
    const sent = await server.sendTransaction(tx);
    await waitTx(server, sent.hash);
    out[id] = sent.hash;
  }
  await env.TX.put("rates", JSON.stringify({ at: Date.now(), rates, txs: out }));
  return { rates, txs: out };
}

// ---------------- keeper ----------------

async function sim(server: rpc.Server, fn: string, args: xdr.ScVal[], from: string) {
  const tx = new TransactionBuilder(new Account(from, "0"), { fee: "100", networkPassphrase: NET })
    .addOperation(new Contract(RINDE).call(fn, ...args)).setTimeout(30).build();
  const s = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(s)) throw new Error(s.error);
  return scValToNative(s.result!.retval);
}

async function keep(env: Env) {
  const server = new rpc.Server(env.RPC_URL);
  const kp = Keypair.fromSecret(env.KEEPER_SECRET);
  const n = Number(await sim(server, "plans_count", [], kp.publicKey()));
  const now = Math.floor(Date.now() / 1000);
  const done: { id: number; hash?: string; error?: string }[] = [];
  for (let id = Math.max(0, n - 200); id < n; id++) {
    const u32 = nativeToScVal(id, { type: "u32" });
    const due = Number(await sim(server, "next_due", [u32], kp.publicKey()));
    if (!due || due > now) continue;
    const p = await sim(server, "plan", [u32], kp.publicKey());
    // Don't burn fees on a payer with nothing saved: an empty attempt is already recorded as Failed.
    // As soon as they top up, savings > 0 and the next tick collects again.
    const sv = await sim(server, "savings", [nativeToScVal(p.payer, { type: "address" })], kp.publicKey());
    if (BigInt(sv.value) === 0n && JSON.stringify(p.last).includes("Failed")) { done.push({ id, error: "skip: payer has no savings" }); continue; }
    try {
      let tx = new TransactionBuilder(await server.getAccount(kp.publicKey()), { fee: "1000000", networkPassphrase: NET })
        .addOperation(new Contract(RINDE).call("collect", u32)).setTimeout(60).build();
      tx = await server.prepareTransaction(tx);
      tx.sign(kp);
      const sent = await server.sendTransaction(tx);
      await waitTx(server, sent.hash);
      done.push({ id, hash: sent.hash });
    } catch (e) {
      done.push({ id, error: String(e).slice(0, 120) + (p?.last ? ` (last ${JSON.stringify(p.last)})` : "") });
    }
  }
  const pix = await settlePixPlans(env, server, kp.publicKey());
  return { collected: done, pix };
}

// ---------------- recurring PIX installments ----------------
/*
  A plan whose payee is the off-ramp deposit account and whose memo is "pix:<sha256(key)[0..24]>" is a
  recurring PIX order. The payer signed create_plan with that memo, so the binding plan ⇄ PIX key is
  authenticated on-chain without publishing the key (LGPD). Every time the plan's total_paid grows
  (whoever called collect), the off-ramp pays that delta out as a PIX — partial installments give
  partial PIX. If the bank rejects, the delta is refunded on-chain to the payer.
*/
type PixPayout = { at: number; usd: number; brl: number; n: number; partial: boolean; status: Status; e2e?: string; refund_tx?: string };
type PixPlan = { id: number; key: string; seen: string; payouts: PixPayout[] };

async function sha(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s.trim().toLowerCase()));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function registerPixPlan(req: Request, env: Env) {
  const b = await req.json<any>().catch(() => ({}));
  const id = Number(b.plan_id), key = String(b.pix_key ?? "").trim();
  if (!Number.isInteger(id) || key.length < 3) return err("invalid_request", "plan_id and pix_key are required");
  const server = new rpc.Server(env.RPC_URL);
  const dep = Keypair.fromSecret(env.ABROAD_SECRET).publicKey();
  let p: any;
  try { p = await sim(server, "plan", [nativeToScVal(id, { type: "u32" })], dep); } catch { return err("invalid_request", "Unknown plan"); }
  if (p.payee !== dep) return err("invalid_request", "Plan does not pay the PIX deposit account");
  if (p.memo !== "pix:" + (await sha(key)).slice(0, 24)) return err("invalid_request", "PIX key does not match the hash the payer signed");
  const rec: PixPlan = { id, key, seen: String(p.total_paid), payouts: [] };
  const prev = await env.TX.get(`p:${id}`);
  if (!prev) await env.TX.put(`p:${id}`, JSON.stringify(rec));
  return json({ ok: true, plan_id: id, deposit_address: dep });
}

async function settlePixPlans(env: Env, server: rpc.Server, from: string) {
  const out: { id: number; usd?: number; status?: string; error?: string }[] = [];
  const list = await env.TX.list({ prefix: "p:" });
  for (const k of list.keys) {
    const rec: PixPlan = JSON.parse((await env.TX.get(k.name))!);
    try {
      const p = await sim(server, "plan", [nativeToScVal(rec.id, { type: "u32" })], from);
      const delta = Number(BigInt(p.total_paid) - BigInt(rec.seen)) / 1e7;
      if (delta <= 0) continue;
      const partial = JSON.stringify(p.last).includes("Partial");
      const po: PixPayout = { at: Date.now(), usd: delta, brl: Math.round(delta * Number(env.BRL_PER_USD) * 100) / 100,
        n: Number(p.next) + (partial ? 1 : 0), partial, status: "PAYMENT_COMPLETED" };
      if (/fail|falla/i.test(rec.key)) {
        po.status = "REFUNDED";
        po.refund_tx = await payBack(env, p.payer, delta, `refund plan ${rec.id}`);
      } else {
        po.e2e = "E" + Date.now() + Math.random().toString(36).slice(2, 12).toUpperCase();
      }
      rec.payouts.push(po);
      rec.seen = String(p.total_paid);
      await env.TX.put(k.name, JSON.stringify(rec));
      out.push({ id: rec.id, usd: delta, status: po.status });
    } catch (e) { out.push({ id: rec.id, error: String(e).slice(0, 100) }); }
  }
  return out;
}

async function pixPlanRoute(env: Env, id: string) {
  const raw = await env.TX.get(`p:${id}`);
  if (!raw) return err("invalid_request", "Not a PIX plan", 404);
  const r: PixPlan = JSON.parse(raw);
  return json({ plan_id: r.id, pix_key: r.key.replace(/^(.{3})[^@]*(@.*)?$/, (_m, a, b) => a + "…" + (b ?? r.key.slice(-3))), payouts: r.payouts });
}

async function waitTx(server: rpc.Server, hash: string) {
  for (let i = 0; i < 20; i++) {
    const r = await server.getTransaction(hash);
    if (r.status === "SUCCESS") return;
    if (r.status === "FAILED") throw new Error("tx failed");
    await new Promise((res) => setTimeout(res, 1000));
  }
}

// ---------------- off-ramp ----------------

function makeQuote(env: Env, brl: number, asset: string): Quote {
  const rate = Number(env.BRL_PER_USD);
  const usd = brl / rate;
  const fee = r7(usd * FEE_BPS / 10_000 + FEE_FIXED);
  return { quote_id: crypto.randomUUID(), value: r7(usd + fee), brl: Math.round(brl * 100) / 100, fee, expiration_time: Date.now() + QUOTE_TTL, asset };
}

async function quoteRoute(req: Request, env: Env, reverse: boolean) {
  const b = await req.json<any>().catch(() => ({}));
  if (b.payment_method !== "PIX" || b.target_currency !== "BRL") return err("corridor_unavailable", "Only PIX → BRL is available on this testnet mirror");
  if (b.network !== "STELLAR") return err("invalid_request", "network must be STELLAR");
  const asset = String(b.crypto_currency ?? "USDC");
  let q: Quote;
  if (reverse) {
    const src = Number(b.source_amount);
    if (!(src > 0)) return err("invalid_request", "source_amount must be > 0");
    const usd = (src - FEE_FIXED) / (1 + FEE_BPS / 10_000);
    q = makeQuote(env, usd * Number(env.BRL_PER_USD), asset);
    q.value = r7(src);
  } else {
    const brl = Number(b.amount);
    if (!(brl > 0)) return err("invalid_request", "amount must be > 0");
    q = makeQuote(env, brl, asset);
  }
  if (q.brl < 1) return err("minimum", "The minimum allowed amount for BRL is 1 BRL");
  if (q.brl > 50_000) return err("maximum", "The maximum allowed amount for BRL is 50,000 BRL");
  await env.TX.put(`q:${q.quote_id}`, JSON.stringify(q), { expirationTtl: 3600 });
  return json({ quote_id: q.quote_id, expiration_time: q.expiration_time, value: q.value, target_amount: q.brl,
    fee: { amount: String(q.fee), currency: asset, type: "combined" } });
}

async function acceptRoute(req: Request, env: Env) {
  const b = await req.json<any>().catch(() => ({}));
  const raw = await env.TX.get(`q:${b.quote_id}`);
  if (!raw) return err("invalid_request", "Unknown quote");
  const quote: Quote = JSON.parse(raw);
  if (Date.now() > quote.expiration_time) return err("invalid_request", "Quote expired — request a new one");
  if (!b.account_number || String(b.account_number).length < 3) return err("invalid_request", "account_number (PIX key) is required");
  const id = crypto.randomUUID();
  const reference = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(12)))); // ≤ 28 bytes, like Abroad
  const tx: Tx = { id, quote, user_id: String(b.user_id ?? ""), account_number: String(b.account_number), reference,
    status: "AWAITING_PAYMENT", created: Date.now(), history: [{ status: "AWAITING_PAYMENT", at: Date.now() }] };
  await env.TX.put(`t:${id}`, JSON.stringify(tx), { expirationTtl: 7 * 86400 });
  return json({ id, kycRequired: false, transaction_reference: reference, payment_context: {
    amount: quote.value, blockchain: "STELLAR", chainId: "stellar:testnet", cryptoCurrency: quote.asset, decimals: 7,
    depositAddress: Keypair.fromSecret(env.ABROAD_SECRET).publicKey(), memo: reference, memoType: "text",
    asset: { code: "TUSD", issuer: env.TUSD_ISSUER }, rpcUrl: env.HORIZON } });
}

function move(tx: Tx, status: Status, note?: string) {
  tx.status = status;
  tx.history.push({ status, at: Date.now(), note });
}

async function refund(env: Env, tx: Tx, amount: number) {
  return payBack(env, tx.from!, amount, `refund ${tx.reference.slice(0, 20)}`);
}

async function payBack(env: Env, to: string, amount: number, memo: string) {
  const server = new rpc.Server(env.RPC_URL); // only for account sequence
  const kp = Keypair.fromSecret(env.ABROAD_SECRET);
  const acct = await server.getAccount(kp.publicKey());
  const t = new TransactionBuilder(acct, { fee: "1000", networkPassphrase: NET })
    .addOperation(Operation.payment({ destination: to, asset: new Asset("TUSD", env.TUSD_ISSUER), amount: amount.toFixed(7) }))
    .addMemo(Memo.text(memo.slice(0, 28))).setTimeout(60).build();
  t.sign(kp);
  const res = await fetch(`${env.HORIZON}/transactions`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "tx=" + encodeURIComponent(t.toXDR()) });
  const j = await res.json<any>();
  if (!res.ok) throw new Error(JSON.stringify(j.extras?.result_codes ?? j.title));
  return j.hash as string;
}

/** Advance a transaction's state from what is on-chain. Idempotent; safe on every GET. */
async function advance(env: Env, tx: Tx) {
  if (tx.status === "AWAITING_PAYMENT") {
    const dep = Keypair.fromSecret(env.ABROAD_SECRET).publicKey();
    const r = await fetch(`${env.HORIZON}/accounts/${dep}/payments?order=desc&limit=50&join=transactions`);
    const recs: any[] = (await r.json<any>())._embedded?.records ?? [];
    const hit = recs.find((p) => p.to === dep && p.asset_code === "TUSD" && p.transaction?.memo === tx.reference);
    if (hit) {
      tx.paid_hash = hit.transaction_hash; tx.from = hit.from; tx.received = Number(hit.amount);
      move(tx, "PROCESSING", `received ${hit.amount} TUSD`);
    } else if (Date.now() > tx.quote.expiration_time + 5 * 60_000) {
      move(tx, "EXPIRED", "no payment before the quote expired");
    }
  }
  if (tx.status === "PROCESSING") {
    if (tx.received! + 1e-7 < tx.quote.value) {
      move(tx, "WRONG_AMOUNT", `expected ${tx.quote.value}, got ${tx.received}`);
    } else if (/fail|falla/i.test(tx.account_number)) {
      move(tx, "PAYMENT_FAILED", "PIX key rejected by the receiving bank (simulated)");
    } else if (Date.now() - tx.history.at(-1)!.at > 4000) {
      tx.pix_e2e = "E" + Date.now() + Math.random().toString(36).slice(2, 12).toUpperCase();
      move(tx, "PAYMENT_COMPLETED", `PIX sent: R$ ${tx.quote.brl.toFixed(2)} to ${tx.account_number}`);
    }
  }
  if ((tx.status === "PAYMENT_FAILED" || tx.status === "WRONG_AMOUNT") && !tx.refund_hash) {
    tx.refund_hash = await refund(env, tx, tx.received!);
    move(tx, "REFUNDED", `${tx.received} TUSD returned on-chain`);
  }
  return tx;
}

async function getRoute(env: Env, id: string) {
  const raw = await env.TX.get(`t:${id}`);
  if (!raw) return err("invalid_request", "Unknown transaction", 404);
  const before = raw;
  const tx = await advance(env, JSON.parse(raw));
  const out = JSON.stringify(tx);
  if (out !== before) await env.TX.put(`t:${id}`, out, { expirationTtl: 7 * 86400 });
  return json({ id: tx.id, status: tx.status, transaction_reference: tx.reference, target_amount: tx.quote.brl,
    source_amount: tx.quote.value, account_number: tx.account_number, on_chain_tx: tx.paid_hash, refund_tx: tx.refund_hash,
    pix_e2e_id: tx.pix_e2e, history: tx.history });
}

export default {
  async scheduled(_c: ScheduledController, env: Env) {
    console.log("keeper", JSON.stringify(await keep(env)));
    if (new Date().getUTCMinutes() % 10 === 0) console.log("rates", JSON.stringify(await syncRates(env).catch((e) => String(e))));
  },
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    try {
      if (req.method === "POST" && url.pathname === "/quote") return await quoteRoute(req, env, false);
      if (req.method === "POST" && url.pathname === "/quote/reverse") return await quoteRoute(req, env, true);
      if (req.method === "POST" && url.pathname === "/transaction") return await acceptRoute(req, env);
      const m = url.pathname.match(/^\/transaction\/([\w-]+)$/);
      if (req.method === "GET" && m) return await getRoute(env, m[1]);
      if (req.method === "POST" && url.pathname === "/keeper") return json(await keep(env));
      if (req.method === "POST" && url.pathname === "/rates") return json(await syncRates(env));
      if (req.method === "GET" && url.pathname === "/rates") return json(JSON.parse((await env.TX.get("rates")) ?? "null") ?? { rates: await liveRates() });
      if (req.method === "POST" && url.pathname === "/pix-plan") return await registerPixPlan(req, env);
      const pp = url.pathname.match(/^\/pix-plan\/(\d+)$/);
      if (req.method === "GET" && pp) return await pixPlanRoute(env, pp[1]);
      if (url.pathname === "/") return json({ service: "rinde-api", rinde: RINDE, brl_per_usd: Number(env.BRL_PER_USD),
        offramp: "Abroad-compatible PIX mirror (testnet)", deposit_address: Keypair.fromSecret(env.ABROAD_SECRET).publicKey(), keeper: Keypair.fromSecret(env.KEEPER_SECRET).publicKey() });
      return err("invalid_request", "Not found", 404);
    } catch (e) {
      return err("server_error", String(e).slice(0, 200), 500, true);
    }
  },
};
