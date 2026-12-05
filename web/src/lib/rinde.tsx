import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { useWallet } from "./wallet";
import { useI18n } from "./i18n";
import {
  MARKETS, FAUCET, S, safeRead, write, classic, friendbot, accountExists, hasTrust, toAsset, errKey, v,
  type MarketId, type Market, type Sent,
} from "./stellar";

const tag = (x: unknown) => (Array.isArray(x) ? String(x[0]) : String(x));

export type Plan = {
  id: number; payer: string; payee: string; amount: bigint; period: bigint; count: number; first_due: bigint; memo: string;
  next: number; paid_cur: bigint; attempts: number; last: string; total_paid: bigint; status: string;
  due: number; late: boolean; receipts: { n: number; due: bigint; paid_at: bigint; amount: bigint; attempts: number }[];
};

export type Strategy = { name: string; rate_bps: number; nav: bigint; live: boolean };

export type Snap = {
  strategies?: Strategy[]; choice?: number; best?: number;
  nav?: bigint | null; apy?: number | null; liquidity?: bigint | null; readAt: number;
  shares?: bigint | null; value?: bigint | null; wallet?: bigint | null; trust?: boolean; claimed?: boolean | null; exists?: boolean;
  out: Plan[]; inc: Plan[];
};

type Ctx = {
  mk: MarketId; M: Market; setMk: (m: MarketId) => void;
  s: Snap; loading: boolean; busy: boolean; refresh: () => void;
  /** run a signed action with toasts; ctx picks error messages */
  act: (label: string, run: () => Promise<Sent>, ctx?: string) => Promise<Sent | null>;
  call: (contract: string, fn: string, args: ReturnType<typeof v.addr>[]) => () => Promise<Sent>;
  ensureReady: () => Promise<void>;
  liveValue: () => number;
};

const C = createContext<Ctx>(null!);
export const useRinde = () => useContext(C);

const SCALE = 1e9, YEAR = 31_536_000;

async function loadPlan(rinde: string, id: number, me: string): Promise<Plan | null> {
  const [p, due, late, receipts] = await Promise.all([
    safeRead(rinde, "plan", [v.u32(id)], me), safeRead(rinde, "next_due", [v.u32(id)], me),
    safeRead<boolean>(rinde, "is_late", [v.u32(id)], me), safeRead(rinde, "receipts", [v.u32(id)], me),
  ]);
  if (!p) return null;
  return { ...p, id: Number(p.id), next: Number(p.next), count: Number(p.count), attempts: Number(p.attempts),
    last: tag(p.last), status: tag(p.status), due: Number(due ?? 0), late: !!late, receipts: receipts ?? [] };
}

export function RindeProvider({ children }: { children: ReactNode }) {
  const w = useWallet();
  const { t } = useI18n();
  const [mk, setMk] = useState<MarketId>((["usdc", "blend"] as const).find((m) => m === new URLSearchParams(location.search).get("m")) ?? "tusd");
  const [s, setS] = useState<Snap>({ readAt: Date.now(), out: [], inc: [] });
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  const refresh = useCallback(() => setTick((x) => x + 1), []);
  const M = MARKETS[mk];

  useEffect(() => {
    let live = true;
    (async () => {
      const me = w.address;
      const [raw, liquidity, ch, best] = await Promise.all([
        safeRead<Strategy[]>(M.rinde, "strategies"), safeRead<bigint>(M.rinde, "liquidity"),
        me ? safeRead<number>(M.rinde, "strategy_of", [v.addr(me)], me) : 0,
        safeRead<number>(M.rinde, "best"),
      ]);
      const strategies = (raw ?? []).map((x) => ({ name: String(x.name), rate_bps: Number(x.rate_bps), nav: BigInt(x.nav), live: !!x.live }));
      const choice = Number(ch ?? 0);
      const nav = strategies[choice]?.nav ?? null, apy = strategies[choice]?.rate_bps ?? null;
      let mine: Partial<Snap> = { out: [], inc: [] };
      if (me) {
        const a = v.addr(me);
        const exists = await accountExists(me);
        const [sv, wallet, trust, claimed, outIds, incIds] = await Promise.all([
          safeRead<{ shares: bigint; value: bigint }>(M.rinde, "savings", [a], me),
          exists ? safeRead<bigint>(M.asset.sac, "balance", [a], me) : null,
          exists ? hasTrust(me, M.asset) : false,
          safeRead<boolean>(M.faucet ?? FAUCET, "claimed", [a], me),
          safeRead<number[]>(M.rinde, "outgoing", [a], me), safeRead<number[]>(M.rinde, "incoming", [a], me),
        ]);
        const plans = async (ids: number[] | null) =>
          (await Promise.all((ids ?? []).slice(-12).map((i) => loadPlan(M.rinde, Number(i), me)))).filter(Boolean).reverse() as Plan[];
        const [out, inc] = await Promise.all([plans(outIds), plans(incIds)]);
        mine = { shares: sv?.shares ?? 0n, value: sv?.value ?? 0n, wallet, trust, claimed, exists, out, inc };
      }
      if (live) { setS({ strategies, choice, best: Number(best ?? 0), nav, apy, liquidity, readAt: Date.now(), out: [], inc: [], ...mine }); setLoading(false); }
    })();
    return () => { live = false; };
  }, [w.address, mk, tick]); // eslint-disable-line react-hooks/exhaustive-deps

  // Plans move on their own (the keeper collects every minute): poll.
  useEffect(() => { const id = setInterval(refresh, 10000); return () => clearInterval(id); }, [refresh]);

  /** Savings value now, extrapolated between reads with the same formula as the contract. */
  const liveValue = useCallback(() => {
    if (!s.shares || !s.nav || s.apy == null) return Number(s.value ?? 0) / 1e7;
    const dt = (Date.now() - s.readAt) / 1000;
    const nav = Number(s.nav) + (SCALE * s.apy * dt) / (10_000 * YEAR);
    return (Number(s.shares) * nav) / SCALE / 1e7;
  }, [s]);

  const ensureReady = useCallback(async () => {
    if (!w.address || !w.sign) throw new Error(t("connect_first"));
    if (!(await accountExists(w.address))) {
      toast.loading(t("funding"), { id: "prep" });
      await friendbot(w.address);
    }
    if (!(await hasTrust(w.address, M.asset))) {
      toast.loading(t("trustline"), { id: "prep" });
      await classic(w.sign, w.address, [S.Operation.changeTrust({ asset: toAsset(M.asset) })]);
    }
    toast.dismiss("prep");
  }, [w.address, w.sign, M, t]);

  const act: Ctx["act"] = useCallback(async (label, run, ctx) => {
    if (!w.address || !w.sign) { toast.error(t("connect_first")); return null; }
    setBusy(true);
    try {
      await ensureReady();
      const id = toast.loading(`${label} · ${t("working")}`);
      try {
        const r = await run();
        toast.success(`${label} · ${t("done")}`, {
          id, action: { label: t("view_tx"), onClick: () => window.open(`https://stellar.expert/explorer/testnet/tx/${r.hash}`, "_blank") },
        });
        return r;
      } catch (e) {
        const k = errKey(e, ctx);
        toast.error(label, { id, description: k.key ? t(k.key) : k.raw });
        return null;
      }
    } catch (e) {
      toast.dismiss("prep");
      toast.error(label, { description: String((e as Error).message || e) });
      return null;
    } finally { setBusy(false); refresh(); }
  }, [w.address, w.sign, t, refresh, ensureReady]);

  const call: Ctx["call"] = useCallback((contract, fn, args) => () => write(w.sign!, w.address!, contract, fn, args), [w.sign, w.address]);

  return <C.Provider value={{ mk, M, setMk, s, loading, busy, refresh, act, call, ensureReady, liveValue }}>{children}</C.Provider>;
}

export const fmtUsd = (n: number, loc: string, d = 2) =>
  "$" + n.toLocaleString(loc, { minimumFractionDigits: d, maximumFractionDigits: d });

export const until = (unix: number) => {
  const sec = Math.round(unix - Date.now() / 1000);
  if (sec <= 0) return null;
  return sec < 60 ? `${sec} s` : sec < 3600 ? `${Math.ceil(sec / 60)} min` : sec < 86400 ? `${Math.round(sec / 3600)} h` : `${Math.round(sec / 86400)} d`;
};
