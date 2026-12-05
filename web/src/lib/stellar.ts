import * as S from "@stellar/stellar-sdk";
import artifacts from "../../../caatinga.artifacts.json";

export { S };
export const NET = S.Networks.TESTNET;
export const server = new S.rpc.Server("https://soroban-testnet.stellar.org");
export const HORIZON = "https://horizon-testnet.stellar.org";
export const API = import.meta.env.VITE_API_URL || "https://rinde-api.jairoamayac.workers.dev";

// Contract IDs come straight from Caatinga's artifacts: redeploy → the app follows.
const C = artifacts.networks.testnet.contracts as Record<string, { contractId: string }>;
const id = (n: string) => C[n].contractId;

// TUSD: classic Stellar asset + its Stellar Asset Contract (see scripts/setup-asset.sh)
export type AssetInfo = { code: string; issuer: string; sac: string };
export const TUSD: AssetInfo = { code: "TUSD", issuer: "GABSOASPTEDOYL5U65O4XHK24P3SZWYUFEN2KR2OYHZJK57OMRG3FK72", sac: "CDKXIVW2Y65ABOGHXKXRHNL3HAFWF7FQSS4PP33YWFDYSQBPDQ4N6B5N" };
export const CIRCLE_USDC: AssetInfo = { code: "USDC", issuer: "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5", sac: "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA" };

// Blend's testnet USDC (reserve of the Blend v2 TestnetV2 pool). Get it from faucet_blend.
export const BLEND_USDC: AssetInfo = { code: "USDC", issuer: "GATALTGTWIOT6BUDBCZM3Q4OQ4BO2COLOAZ7IYSKPLC2PMSOPPGF5V56", sac: "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU" };
export const BLEND_POOL = "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";

export type MarketId = "tusd" | "usdc" | "blend";
export type Market = { id: MarketId; symbol: string; asset: AssetInfo; rinde: string; faucet: string | null };
export const MARKETS: Record<MarketId, Market> = {
  tusd: { id: "tusd", symbol: "TUSD", asset: TUSD, rinde: id("rinde"), faucet: id("faucet") },
  usdc: { id: "usdc", symbol: "USDC", asset: CIRCLE_USDC, rinde: id("rinde_usdc"), faucet: null },
  blend: { id: "blend", symbol: "USDC", asset: BLEND_USDC, rinde: id("rinde_blend"), faucet: id("faucet_blend") },
};
export const FAUCET = id("faucet");

const READER = "GDEJEE5POOHZTXWQWVACKQWTVHPSZFGTUC5UKZMOEDVM7EXVWLJ6NAC3"; // only used to simulate reads

export const D = 10_000_000n;
export const toUnits = (s: string | number): bigint => {
  const [i, f = ""] = String(s).trim().replace(",", ".").split(".");
  return BigInt(i || 0) * D + BigInt((f + "0000000").slice(0, 7));
};
export const num = (n: bigint | number | null | undefined) => Number(n ?? 0) / 1e7;
export const short = (a?: string | null) => (a ? `${a.slice(0, 5)}…${a.slice(-4)}` : "");
export const v = {
  addr: (a: string) => S.nativeToScVal(a, { type: "address" }),
  i128: (n: bigint | number) => S.nativeToScVal(BigInt(n), { type: "i128" }),
  u32: (n: number) => S.nativeToScVal(n, { type: "u32" }),
  u64: (n: number | bigint) => S.nativeToScVal(BigInt(n), { type: "u64" }),
  str: (s: string) => S.nativeToScVal(s, { type: "string" }),
};

type Arg = ReturnType<typeof S.nativeToScVal>;
export type Signer = (tx: S.Transaction) => Promise<S.Transaction>;
const op = (contract: string, fn: string, args: Arg[]) => new S.Contract(contract).call(fn, ...args);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function read<R = any>(contract: string, fn: string, args: Arg[] = [], from?: string | null): Promise<R> {
  const tx = new S.TransactionBuilder(new S.Account(from || READER, "0"), { fee: "100", networkPassphrase: NET })
    .addOperation(op(contract, fn, args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (S.rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return S.scValToNative(sim.result!.retval) as R;
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const safeRead = <R = any>(...a: Parameters<typeof read>) => read<R>(...a).catch(() => null);

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Sent = { hash: string; result: any };

async function submit(signer: Signer, tx: S.Transaction): Promise<Sent> {
  const signed = await signer(tx);
  const sent = await server.sendTransaction(signed);
  if (sent.status === "ERROR") throw new Error("network_rejected");
  for (let i = 0; i < 40; i++) {
    const r = await server.getTransaction(sent.hash);
    if (r.status === "SUCCESS") return { hash: sent.hash, result: r.returnValue ? S.scValToNative(r.returnValue) : null };
    if (r.status === "FAILED") throw new Error("tx_failed");
    await new Promise((ok) => setTimeout(ok, 1000));
  }
  throw new Error("timeout");
}

/** Invoke a contract method (simulate → sign → send → wait). */
export async function write(signer: Signer, from: string, contract: string, fn: string, args: Arg[]) {
  const acct = await server.getAccount(from);
  let tx: S.Transaction = new S.TransactionBuilder(acct, { fee: "1000000", networkPassphrase: NET })
    .addOperation(op(contract, fn, args)).setTimeout(120).build();
  tx = await server.prepareTransaction(tx);
  return submit(signer, tx);
}

/** Classic operations (trustline, payment with memo) — the asset's trustline and the off-ramp leg. */
export async function classic(signer: Signer, from: string, ops: S.xdr.Operation[], memo?: string) {
  const acct = await server.getAccount(from);
  const b = new S.TransactionBuilder(acct, { fee: "10000", networkPassphrase: NET });
  ops.forEach((o) => b.addOperation(o));
  if (memo) b.addMemo(S.Memo.text(memo));
  return submit(signer, b.setTimeout(120).build());
}

export const toAsset = (a: AssetInfo) => new S.Asset(a.code, a.issuer);

export async function hasTrust(addr: string, a: AssetInfo) {
  const r = await fetch(`${HORIZON}/accounts/${addr}`);
  if (!r.ok) return false;
  const j = await r.json();
  return (j.balances as { asset_code?: string; asset_issuer?: string }[]).some((b) => b.asset_code === a.code && b.asset_issuer === a.issuer);
}

export async function friendbot(addr: string) {
  const r = await fetch(`https://friendbot.stellar.org/?addr=${addr}`);
  if (!r.ok && r.status !== 400) throw new Error("friendbot");
}
export async function accountExists(addr: string) {
  try { await server.getAccount(addr); return true; } catch { return false; }
}

// Contract error codes → i18n keys
const CODES: Record<string, Record<number, string>> = {
  rinde: { 1: "err_amount", 2: "err_savings", 3: "err_liquidity", 4: "err_plan", 5: "err_noplan", 6: "err_inactive", 7: "err_notdue" },
  faucet: { 1: "err_claimed", 2: "err_faucet_empty" },
  token: { 10: "err_balance", 13: "err_trust" },
};
export function errKey(e: unknown, ctx = "rinde"): { key?: string; raw: string } {
  const m = String((e as Error)?.message || e);
  if (/trustline/i.test(m)) return { key: "err_trust", raw: m };
  const codes = [...m.matchAll(/Error\(Contract, #(\d+)\)/g)].map((x) => +x[1]);
  if (codes.length) {
    const k = CODES[ctx]?.[codes[0]] ?? CODES.token[codes[0]];
    if (k) return { key: k, raw: m };
  }
  return { raw: m.length > 200 ? m.slice(0, 200) + "…" : m };
}
