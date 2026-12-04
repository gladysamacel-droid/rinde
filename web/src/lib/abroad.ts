/**
 * Abroad off-ramp client. Same routes and fields as https://api.abroad.finance (quote → transaction →
 * send USDC with memo → track status). On testnet it talks to our Abroad-compatible mirror
 * (rinde-api Worker) because Abroad is production-only; switch API + add X-API-Key for production.
 */
import { API } from "./stellar";

export type AbroadQuote = { quote_id: string; expiration_time: number; value: number; target_amount: number; fee: { amount: string; currency: string } };
export type AbroadTx = {
  id: string; transaction_reference: string;
  payment_context: { amount: number; depositAddress: string; memo: string; asset: { code: string; issuer: string } };
};
export type AbroadStatus = {
  id: string; status: string; target_amount: number; source_amount: number; account_number: string;
  on_chain_tx?: string; refund_tx?: string; pix_e2e_id?: string; history: { status: string; at: number; note?: string }[];
};
export type AbroadError = { code: string; reason: string; retryable: boolean };

async function call<T>(path: string, body?: unknown): Promise<T> {
  const r = await fetch(API + path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {});
  const j = await r.json();
  if (!r.ok) throw Object.assign(new Error((j as AbroadError).reason ?? "abroad_error"), j);
  return j as T;
}

const base = { crypto_currency: "USDC", network: "STELLAR", payment_method: "PIX", target_currency: "BRL" };
export const quoteBRL = (amount: number) => call<AbroadQuote>("/quote", { ...base, amount });
export const quoteFrom = (source_amount: number) => call<AbroadQuote>("/quote/reverse", { ...base, source_amount });
export const accept = (quote_id: string, user_id: string, account_number: string) =>
  call<AbroadTx>("/transaction", { quote_id, user_id, account_number });
export const status = (id: string) => call<AbroadStatus>(`/transaction/${id}`);

/** Local record of a withdrawal so a half-done one (withdrawn but not sent) can be resumed. */
export type PixRecord = {
  id: string; key: string; brl: number; value: number; memo: string; deposit: string;
  stage: "quoted" | "withdrawn" | "sent" | "returned"; withdrawHash?: string; sendHash?: string; created: number; status?: string;
};
const K = (addr: string) => `rinde.pix.${addr}`;
export const loadPix = (addr: string): PixRecord[] => { try { return JSON.parse(localStorage.getItem(K(addr)) || "[]"); } catch { return []; } };
export const savePix = (addr: string, r: PixRecord) => {
  const all = loadPix(addr).filter((x) => x.id !== r.id);
  localStorage.setItem(K(addr), JSON.stringify([r, ...all].slice(0, 20)));
};

// ---- recurring PIX installments ----
/** Off-ramp deposit account: a plan paying it, with memo "pix:<hash>", is a recurring PIX order. */
export const PIX_DEPOSIT = "GDMEAUYLTD7EIK6EP4G2LYOYIYDP3EVUJUER3AUTGBH4ANULP6F7T3P7";
export async function pixMemo(key: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key.trim().toLowerCase()));
  return "pix:" + [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("").slice(0, 24);
}
export type PixPayout = { at: number; usd: number; brl: number; n: number; partial: boolean; status: string; e2e?: string; refund_tx?: string };
export const registerPixPlan = (plan_id: number, pix_key: string) => call<{ ok: boolean }>("/pix-plan", { plan_id, pix_key });
export const pixPlan = (id: number) => call<{ plan_id: number; pix_key: string; payouts: PixPayout[] }>(`/pix-plan/${id}`);
