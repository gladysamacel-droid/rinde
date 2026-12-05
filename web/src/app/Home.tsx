import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n, locale } from "@/lib/i18n";
import { useWallet } from "@/lib/wallet";
import { useRinde, fmtUsd, type Plan } from "@/lib/rinde";
import { FAUCET, toUnits, num, v } from "@/lib/stellar";
import { loadPix, PIX_DEPOSIT, pixMemo, registerPixPlan } from "@/lib/abroad";
import { IconCheck } from "@/brand/icons";
import { cn } from "@/lib/utils";
import { Card, Screen, Sheet, Field, Ticker, Art, Label } from "./kit";
import { PlanCard } from "./Plans";
import type { Tab } from "./App";

export const DEMO_CAFE = "GCGDNQFBORWI3YY6J2G4M5BOY426LKQPEK3K2LWRGEHPFWVGOYUXMV6Q";
export const DEMO_PIX = "ana@exemplo.com.br";
const U = 10_000_000n;

export function Home({ go }: { go: (t: Tab) => void }) {
  const { t, lang } = useI18n();
  const loc = locale(lang);
  const { s, M, liveValue, act, call, busy } = useRinde();
  const w = useWallet();
  const [now, setNow] = useState(0);
  useEffect(() => { const id = setInterval(() => setNow((x) => x + 1), 100); return () => clearInterval(id); }, []);
  const val = liveValue();
  const [sheet, setSheet] = useState<"deposit" | "withdraw" | null>(null);
  const apy = s.apy != null ? (s.apy / 100).toLocaleString(loc, { maximumFractionDigits: 2 }) + " %" : "—";

  return (
    <Screen>
      <GuidedDemo go={go} />

      <div className="rounded-[30px] p-5 shadow-[0_18px_40px_rgba(10,125,87,.25)] relative overflow-hidden"
        style={{ background: "linear-gradient(150deg,var(--hero-from),var(--hero-to))", color: "var(--hero-ink)" }}>
        <Art name="piggy" size={110} className="absolute -right-3 -top-2 opacity-95 float" />
        <p className="text-[14px] font-medium opacity-85">{t("savings")} · {M.symbol}</p>
        <p className="text-[42px] font-bold tracking-[-0.04em] leading-tight mt-1" data-tick={now}><Ticker value={val} loc={loc} /></p>
        <p className="text-[13px] font-semibold mt-1 inline-flex items-center gap-1.5 rounded-full bg-white/18 px-2.5 py-1">
          <span className="size-1.5 rounded-full bg-white animate-pulse" />{t("earning", { apy })}
        </p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <Button variant="secondary" className="bg-white text-[#0a7d57] hover:bg-white/90" onClick={() => setSheet("deposit")}>{t("deposit")}</Button>
          <Button variant="secondary" className="bg-white/18 text-white hover:bg-white/25 border border-white/30" onClick={() => setSheet("withdraw")}>{t("withdraw")}</Button>
        </div>
      </div>

      <YieldPicker />

      <Card className="flex items-center justify-between">
        <div><Label>{t("in_wallet")}</Label><p className="num text-[20px]">{fmtUsd(num(s.wallet), loc)} <span className="text-[13px] text-ink-soft">{M.symbol}</span></p></div>
        {M.id === "usdc" && <p className="text-[12px] text-ink-soft max-w-[180px] text-right">{t("usdc_note")}</p>}
        {M.id === "blend" && !s.claimed && (
          <Button size="sm" variant="soft" disabled={busy || !w.address}
            onClick={() => act(t("blend_faucet"), call(M.faucet!, "claim", [v.addr(w.address!)]), "faucet")}>{t("blend_faucet")}</Button>
        )}
      </Card>


      <MoneySheet mode={sheet} onClose={() => setSheet(null)} />
    </Screen>
  );
}

const SRC_NOTE: Record<string, string> = {
  "Etherfuse USTRY": "src_ustry", "Etherfuse CETES": "src_cetes", "Etherfuse TESOURO": "src_tesouro", "Blend USDC": "src_blend",
};
const BLEND_POOL_URL = "https://stellar.expert/explorer/testnet/contract/CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";

/** Where the savings earn. Rates are the live ones of each real source (synced on-chain by the oracle);
 *  one tap moves all the savings to another source, keeping their value. */
function YieldPicker() {
  const { t, lang } = useI18n();
  const loc = locale(lang);
  const w = useWallet();
  const { s, M, act, call, busy } = useRinde();
  const list = s.strategies ?? [];
  if (!list.length) return null;
  const best = s.best ?? 0; // chosen on-chain by rinde.best() from the yield_feed quotes
  const pct = (bps: number) => (bps / 100).toLocaleString(loc, { maximumFractionDigits: 2 }) + " %";
  const mine = s.choice ?? 0;
  const hasSavings = (s.shares ?? 0n) > 0n;
  return (
    <Card className="space-y-2">
      <div className="flex items-baseline justify-between">
        <Label className="font-semibold text-[15px] text-ink">{t("yield_src")}</Label>
        <span className="text-[11px] text-ink-soft">{t("rates_live")}</span>
      </div>
      {list.map((x, i) => (
        <div key={i} className={cn("flex items-center gap-3 rounded-2xl px-3 py-2.5 border", i === mine ? "border-sats bg-sats/10" : "border-transparent bg-paper")}>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-[14px] truncate">{x.name}
              {i === best && <span className="ml-1.5 text-[10.5px] font-bold rounded-full bg-sats text-white px-1.5 py-0.5 align-middle">{t("best")}</span>}
            </p>
            <p className="text-[11.5px] text-ink-soft">{t(SRC_NOTE[x.name] ?? "src_blend")}</p>
            {x.live
              ? <a href={BLEND_POOL_URL} target="_blank" className="inline-block mt-0.5 text-[10.5px] font-semibold rounded-full bg-sats/15 text-sats-edge px-1.5">{t("tag_live")}</a>
              : <span className="inline-block mt-0.5 text-[10.5px] font-semibold rounded-full bg-paper-2 text-ink-soft px-1.5">{t("tag_sim")}</span>}
          </div>
          <p className="num font-bold text-[16px]">{pct(x.rate_bps)}</p>
          {i === mine
            ? <span className="text-[11.5px] font-semibold text-sats-edge w-[64px] text-center">{t("current")}</span>
            : <Button size="sm" variant="soft" className="w-[64px]" disabled={busy || !w.address}
                onClick={() => act(t("switch_to", { x: x.name }), call(M.rinde, "switch", [v.addr(w.address!), v.u32(i)]))}>{t("switch")}</Button>}
        </div>
      ))}
      {mine !== best && hasSavings && (
        <div className="rounded-xl bg-butter px-3 py-2 space-y-2">
          <p className="text-[12.5px]">{t("better_hint", { x: list[best].name, r: pct(list[best].rate_bps) })}</p>
          <Button size="sm" className="w-full" disabled={busy} onClick={() => act(t("switch_best"), call(M.rinde, "switch_best", [v.addr(w.address!)]))}>{t("switch_best")}</Button>
        </div>
      )}
      <p className="text-[11px] text-ink-soft">{t(list.some((x) => x.live) ? "yield_note_blend" : "yield_note")}</p>
    </Card>
  );
}

function MoneySheet({ mode, onClose }: { mode: "deposit" | "withdraw" | null; onClose: () => void }) {
  const { t, lang } = useI18n();
  const w = useWallet();
  const { s, M, act, call, busy, liveValue } = useRinde();
  const [amt, setAmt] = useState("");
  const max = mode === "deposit" ? num(s.wallet) : Math.floor(liveValue() * 1e7) / 1e7;
  const go = async () => {
    const a = toUnits(amt || "0");
    const fn = mode === "deposit"
      ? call(M.rinde, "deposit", [v.addr(w.address!), v.i128(a)])
      : call(M.rinde, "withdraw", [v.addr(w.address!), v.i128(a), v.addr(w.address!)]);
    if (await act(t(mode!), fn)) { setAmt(""); onClose(); }
  };
  return (
    <Sheet open={!!mode} onOpenChange={(o) => !o && onClose()} title={mode ? t(mode) : ""} art={<Art name={mode === "deposit" ? "piggy" : "dollar"} size={56} />}>
      <Field label={t("amount")} value={amt} onChange={setAmt} inputMode="decimal" placeholder="0"
        suffix={<button className="text-sats-edge" onClick={() => setAmt(String(max))}>{t("max")} {fmtUsd(max, locale(lang))}</button>} />
      <Button size="lg" className="w-full" disabled={busy || !(Number(amt) > 0)} onClick={go}>{mode ? t(mode) : ""} {amt && fmtUsd(Number(amt), locale(lang))}</Button>
    </Sheet>
  );
}

/** Step-by-step demo. Every step is derived from on-chain state, so it survives reloads. */
export function GuidedDemo({ go }: { go: (t: Tab) => void }) {
  const { t } = useI18n();
  const w = useWallet();
  const { s, M, act, call, busy } = useRinde();
  const [hide, setHide] = useState(() => localStorage.getItem("rinde.demoHidden") === w.address);
  if (M.id !== "tusd" || hide || !w.address) return null;

  const plan: Plan | undefined = s.out.find((p) => p.payee === PIX_DEPOSIT || p.payee === DEMO_CAFE);
  const pix = loadPix(w.address).length > 0;
  const steps = [
    { k: "d1", done: !!s.claimed, run: () => act(t("d1"), call(FAUCET, "claim", [v.addr(w.address!)]), "faucet") },
    { k: "d2", done: (s.shares ?? 0n) > 0n || !!plan, run: () => act(t("d2"), call(M.rinde, "deposit", [v.addr(w.address!), v.i128(100n * U)])) },
    { k: "d3", done: !!plan, run: async () => {
      const r = await act(t("d3"), call(M.rinde, "create_plan", [
        v.addr(w.address!), v.addr(PIX_DEPOSIT), v.i128(40n * U), v.u64(60), v.u32(3), v.u64(Math.floor(Date.now() / 1000) + 15), v.str(await pixMemo(DEMO_PIX)),
      ]));
      if (r) await registerPixPlan(Number(r.result), DEMO_PIX).catch(() => {});
      return r;
    } },
    { k: "d4", done: !!plan && (plan.next >= 2 && plan.last !== "Paid" || plan.status === "Completed"), run: null },
    { k: "d5", done: plan?.status === "Completed", run: () => act(t("d5"), call(M.rinde, "deposit", [v.addr(w.address!), v.i128(30n * U)])) },
    { k: "d6", done: pix, run: () => { go("pix"); return Promise.resolve(null); } },
  ];
  const cur = steps.findIndex((x) => !x.done);
  if (cur === -1 && pix) return (
    <Card tone="mint" className="flex items-center gap-3">
      <Art name="shield" size={52} />
      <p className="flex-1 font-semibold">{t("demo_title")} · {t("done_step")} ✓</p>
      <button className="text-ink-soft" onClick={() => { localStorage.setItem("rinde.demoHidden", w.address!); setHide(true); }}>✕</button>
    </Card>
  );
  const canD5 = cur === 4 && plan && (plan.last === "Partial" || plan.last === "Failed");

  return (
    <Card className="space-y-3 border-2 border-sats/30">
      <div className="flex items-center justify-between">
        <p className="font-semibold text-[17px]">{t("demo_title")}</p>
        <span className="font-mono text-[12px] text-ink-soft">{Math.min(cur + 1, 6)}/6</span>
      </div>
      <ol className="space-y-2">
        {steps.map((st, i) => {
          const active = i === cur;
          return (
            <li key={st.k} className={cn("flex gap-3 rounded-2xl p-2.5 transition-colors", active ? "bg-dolar-tint" : "")}>
              <span className={cn("size-7 shrink-0 rounded-full grid place-items-center text-[13px] font-bold",
                st.done ? "bg-sats text-white" : active ? "bg-ink text-paper" : "bg-paper-2 text-ink-soft")}>
                {st.done ? <IconCheck size={16} /> : i + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className={cn("font-semibold text-[15px]", !active && !st.done && "text-ink-soft")}>{t(st.k)}</p>
                {active && <p className="text-[13px] text-ink-soft mt-0.5">{t(st.k + "_b")}</p>}
                {active && st.run && (st.k !== "d5" || canD5) && (
                  <Button size="sm" className="mt-2" disabled={busy} onClick={() => st.run!()}>{t("go")} →</Button>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {plan && (cur === 3 || cur === 4) && <PlanCard p={plan} compact />}
    </Card>
  );
}
