import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useI18n, locale } from "@/lib/i18n";
import { useWallet } from "@/lib/wallet";
import { useRinde, fmtUsd } from "@/lib/rinde";
import { S, classic, toAsset, toUnits, v, write } from "@/lib/stellar";
import { quoteFrom, quoteBRL, accept, status, loadPix, savePix, type AbroadQuote, type AbroadStatus, type PixRecord } from "@/lib/abroad";
import { IconCheck } from "@/brand/icons";
import { cn } from "@/lib/utils";
import { Card, Screen, Title, Field, Pill, Art, Label, Chips, type Tone } from "./kit";

const brlFmt = (n: number, loc: string) => n.toLocaleString(loc, { style: "currency", currency: "BRL" });

/**
 * Off-ramp to PIX via Abroad. Three legs, each can fail on its own:
 *   1. rinde.withdraw  — savings → your wallet          (Soroban)
 *   2. payment + memo  — your wallet → Abroad deposit   (classic; memo identifies the order)
 *   3. Abroad pays PIX — or refunds on-chain if the bank rejects it
 * If leg 2 doesn't happen, the record stays "withdrawn": money is safe in your wallet and the screen
 * offers to retry the send or put it back into savings.
 */
export function Pix() {
  const { t, lang } = useI18n();
  const loc = locale(lang);
  const w = useWallet();
  const { M, liveValue, busy, ensureReady, refresh } = useRinde();
  const [mode, setMode] = useState<"all" | "brl">("all");
  const [brl, setBrl] = useState("100");
  const [key, setKey] = useState("");
  const [q, setQ] = useState<AbroadQuote | null>(null);
  const [working, setWorking] = useState(false);
  const [recs, setRecs] = useState<PixRecord[]>(() => (w.address ? loadPix(w.address) : []));
  const reload = () => w.address && setRecs(loadPix(w.address));
  const saved = Math.floor(liveValue() * 1e7) / 1e7;

  if (M.id !== "tusd") return <Screen><Title>{t("pix_title")}</Title><Card>{t("usdc_note")}</Card></Screen>;

  const getQuote = async () => {
    try {
      setQ(mode === "all" ? await quoteFrom(Math.floor(saved * 100) / 100) : await quoteBRL(Number(brl)));
    } catch (e) { toast.error(t("quote"), { description: (e as Error).message }); }
  };

  const send = async (r: PixRecord) => {
    const hash = (await classic(w.sign!, w.address!, [S.Operation.payment({ destination: r.deposit, asset: toAsset(M.asset), amount: r.value.toFixed(7) })], r.memo)).hash;
    r.stage = "sent"; r.sendHash = hash; savePix(w.address!, r); reload();
  };

  const run = async () => {
    if (!q || !w.address || !w.sign) return;
    setWorking(true);
    let r: PixRecord | null = null;
    try {
      await ensureReady();
      const tx = await accept(q.quote_id, w.address, key.trim());
      r = { id: tx.id, key: key.trim(), brl: q.target_amount, value: tx.payment_context.amount, memo: tx.payment_context.memo,
        deposit: tx.payment_context.depositAddress, stage: "quoted", created: Date.now() };
      savePix(w.address, r); reload();
      // leg 1: take it out of savings (anything savings can't cover must already be in the wallet)
      const need = toUnits(r.value.toFixed(7));
      const fromSavings = need < toUnits(saved.toFixed(7)) ? need : toUnits(saved.toFixed(7));
      if (fromSavings > 0n) {
        const h = await write(w.sign, w.address, M.rinde, "withdraw", [v.addr(w.address), v.i128(fromSavings), v.addr(w.address)]);
        r.withdrawHash = h.hash;
      }
      r.stage = "withdrawn"; savePix(w.address, r); reload();
      // leg 2: send to Abroad with the order memo
      await send(r);
      setQ(null);
    } catch (e) {
      toast.error(t("pix_title"), { description: (e as Error).message });
    } finally { setWorking(false); refresh(); }
  };

  return (
    <Screen>
      <Title sub={t("pix_sub")} art={<Art name="dollar" size={84} />}>{t("pix_title")}</Title>

      {recs.filter((r) => r.stage === "withdrawn").map((r) => <Stuck key={r.id} r={r} onSend={() => send(r).catch((e) => toast.error(String(e.message)))} onReload={reload} />)}

      <Card className="space-y-3">
        <Field label={t("pix_key")} value={key} onChange={(x) => { setKey(x); setQ(null); }} placeholder={t("pix_key_ph")} />
        <Chips value={mode} onChange={(m) => { setMode(m); setQ(null); }} options={[
          { id: "all", label: `${t("max")} ${fmtUsd(saved, loc)}` }, { id: "brl", label: "R$" },
        ]} />
        {mode === "brl" && <Field label={t("brl")} value={brl} onChange={(x) => { setBrl(x); setQ(null); }} inputMode="decimal" suffix="BRL" />}
        {!q ? (
          <Button className="w-full" size="lg" variant="soft" disabled={key.trim().length < 3 || busy || working} onClick={getQuote}>{t("quote")}</Button>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl bg-pix-tint p-3 space-y-1.5 text-[14px]">
              <Row k={t("brl")} v={<b className="text-[18px]">{brlFmt(q.target_amount, loc)}</b>} />
              <Row k={t("you_send")} v={`${q.value.toLocaleString(loc, { maximumFractionDigits: 4 })} ${M.symbol}`} />
              <Row k={t("fee")} v={`${Number(q.fee.amount).toLocaleString(loc, { maximumFractionDigits: 4 })} ${M.symbol}`} />
              <Row k={t("rate")} v={`1 USD = ${((q.target_amount) / (q.value - Number(q.fee.amount))).toLocaleString(loc, { maximumFractionDigits: 2 })} BRL`} />
            </div>
            <Button className="w-full !bg-pix hover:!bg-pix/90" size="lg" disabled={working} onClick={run}>{working ? "…" : t("confirm_pix")}</Button>
          </div>
        )}
        <p className="text-[12px] text-ink-soft">{t("pix_fail_tip")}</p>
      </Card>

      {recs.length > 0 && <Label className="font-semibold text-[15px] text-ink">{t("history")}</Label>}
      {recs.map((r) => <PixRow key={r.id} r={r} />)}
    </Screen>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return <div className="flex justify-between gap-3"><span className="text-ink-soft">{k}</span><span className="font-medium text-right">{v}</span></div>;
}

/** Partial state: money left savings but never reached Abroad. */
function Stuck({ r, onSend, onReload }: { r: PixRecord; onSend: () => void; onReload: () => void }) {
  const { t } = useI18n();
  const w = useWallet();
  const { M, act, call, busy } = useRinde();
  const back = async () => {
    if (await act(t("back_to_savings"), call(M.rinde, "deposit", [v.addr(w.address!), v.i128(toUnits(r.value.toFixed(7)))]))) {
      r.stage = "returned"; savePix(w.address!, r); onReload();
    }
  };
  return (
    <Card tone="butter" className="space-y-2">
      <p className="text-[14px] font-medium">{t("pix_pending_send")}</p>
      <div className="flex gap-2">
        <Button size="sm" className="flex-1" disabled={busy} onClick={onSend}>{t("retry_send")}</Button>
        <Button size="sm" variant="outline" className="flex-1" disabled={busy} onClick={back}>{t("back_to_savings")}</Button>
      </div>
    </Card>
  );
}

const FINAL = ["PAYMENT_COMPLETED", "REFUNDED", "EXPIRED"];

function PixRow({ r }: { r: PixRecord }) {
  const { t, lang } = useI18n();
  const loc = locale(lang);
  const w = useWallet();
  const { refresh } = useRinde();
  const [st, setSt] = useState<AbroadStatus | null>(null);
  useEffect(() => {
    if (r.stage !== "sent") return;
    let live = true;
    const poll = async () => {
      try {
        const x = await status(r.id);
        if (!live) return;
        setSt(x);
        if (x.status !== r.status) { r.status = x.status; savePix(w.address!, r); if (x.status === "REFUNDED") refresh(); }
        if (!FINAL.includes(x.status)) setTimeout(poll, 2500);
      } catch { if (live) setTimeout(poll, 5000); }
    };
    poll();
    return () => { live = false; };
  }, [r.id, r.stage]); // eslint-disable-line react-hooks/exhaustive-deps

  const s = st?.status ?? r.status ?? (r.stage === "sent" ? "AWAITING_PAYMENT" : r.stage === "returned" ? "REFUNDED" : "AWAITING_PAYMENT");
  const tone: Tone = s === "PAYMENT_COMPLETED" ? "ok" : s === "REFUNDED" || s === "PAYMENT_FAILED" || s === "WRONG_AMOUNT" ? "bad" : s === "EXPIRED" ? "idle" : "pix";
  const legs = [
    { k: "ps_quote", done: true },
    { k: "ps_withdraw", done: r.stage !== "quoted" },
    { k: "ps_send", done: r.stage === "sent" },
    { k: "ps_pix", done: s === "PAYMENT_COMPLETED", bad: s === "REFUNDED" || s === "PAYMENT_FAILED" },
  ];
  const ex = (h?: string) => h && <a className="underline" target="_blank" href={`https://stellar.expert/explorer/testnet/tx/${h}`}>tx ↗</a>;
  return (
    <Card className="space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold">{brlFmt(r.brl, loc)} <span className="text-ink-soft font-normal text-[13px]">· {r.value.toLocaleString(loc, { maximumFractionDigits: 2 })} TUSD</span></p>
          <p className="text-[12px] text-ink-soft truncate">PIX → {r.key}</p>
        </div>
        <Pill tone={tone}>{t(s)}</Pill>
      </div>
      <div className="flex items-center gap-1">
        {legs.map((l, i) => (
          <div key={l.k} className="flex-1 flex flex-col items-center gap-1">
            <span className={cn("size-6 rounded-full grid place-items-center text-[11px] font-bold",
              l.bad ? "bg-margen text-white" : l.done ? "bg-pix text-white" : "bg-paper-2 text-ink-soft")}>{l.bad ? "!" : l.done ? <IconCheck size={13} /> : i + 1}</span>
            <span className="text-[10px] text-ink-soft text-center leading-tight">{t(l.k)}</span>
          </div>
        ))}
      </div>
      {st?.history && (
        <ul className="text-[12px] text-ink-soft space-y-0.5 border-t border-paper-2 pt-2">
          {st.history.map((h, i) => <li key={i}>{new Date(h.at).toLocaleTimeString(loc)} · <b className="text-ink">{t(h.status)}</b>{h.note ? ` — ${h.note}` : ""}</li>)}
        </ul>
      )}
      <p className="text-[12px] text-ink-soft flex gap-3">{ex(r.withdrawHash)}{ex(r.sendHash)}{ex(st?.refund_tx)}{st?.pix_e2e_id && <span className="font-mono">E2E {st.pix_e2e_id}</span>}</p>
    </Card>
  );
}
