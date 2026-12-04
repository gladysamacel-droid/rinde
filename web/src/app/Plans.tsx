import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { useI18n, locale } from "@/lib/i18n";
import { useWallet } from "@/lib/wallet";
import { useRinde, fmtUsd, until, type Plan } from "@/lib/rinde";
import { num, short, toUnits, v, hasTrust, MARKETS } from "@/lib/stellar";
import { PIX_DEPOSIT, pixMemo, registerPixPlan, pixPlan, type PixPayout } from "@/lib/abroad";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Card, Screen, Title, Sheet, Field, Chips, Pill, Art, Label, type Tone } from "./kit";

function useNow() {
  const [, set] = useState(0);
  useEffect(() => { const id = setInterval(() => set((x) => x + 1), 1000); return () => clearInterval(id); }, []);
}

/** One installment plan: a dot per installment (paid · partial · failed · pending) and what happens next. */
export function PlanCard({ p, compact, incoming }: { p: Plan; compact?: boolean; incoming?: boolean }) {
  const { t, lang } = useI18n();
  const loc = locale(lang);
  const w = useWallet();
  const { M, act, call, busy } = useRinde();
  useNow();
  const left = until(p.due);
  const isPix = p.payee === PIX_DEPOSIT;
  const [payouts, setPayouts] = useState<PixPayout[] | null>(null);
  const [pixKey, setPixKey] = useState<string>("");
  useEffect(() => {
    if (!isPix) return;
    let live = true;
    const load = () => pixPlan(p.id).then((r) => { if (live) { setPayouts(r.payouts); setPixKey(r.pix_key); } }).catch(() => {});
    load();
    const id = setInterval(load, 8000);
    return () => { live = false; clearInterval(id); };
  }, [isPix, p.id, String(p.total_paid)]); // eslint-disable-line react-hooks/exhaustive-deps
  const amount = num(p.amount);
  const status: [string, Tone] =
    p.status === "Completed" ? [t("st_completed"), "ok"] : p.status === "Cancelled" ? [t("st_cancelled"), "idle"]
    : p.late ? [t("o_late"), "bad"] : p.last === "Partial" ? [t("o_partial"), "warn"] : p.last === "Failed" ? [t("o_failed"), "bad"] : [t("st_active"), "ok"];

  return (
    <Card className={cn("space-y-3", compact && "p-3 shadow-none bg-paper")}>
      <div className="flex items-start gap-3">
        {!compact && <Art name="shop" size={48} />}
        <div className="flex-1 min-w-0">
          <p className="font-semibold capitalize truncate">{isPix ? "PIX" : p.memo} · {fmtUsd(amount, loc)} × {p.count}</p>
          <p className="text-[12px] text-ink-soft font-mono">{incoming ? "← " + short(p.payer) : isPix ? `→ PIX ${pixKey}` : "→ " + short(p.payee)}</p>
        </div>
        <Pill tone={status[1]}>{status[0]}</Pill>
      </div>

      <div className="flex gap-1.5">
        {Array.from({ length: p.count }, (_, i) => {
          const paid = i < p.next;
          const cur = i === p.next && p.status === "Active";
          const part = cur && p.paid_cur > 0n;
          const failed = cur && p.last === "Failed";
          return (
            <div key={i} className="flex-1">
              <div className={cn("h-2.5 rounded-full overflow-hidden bg-paper-2", failed && "bg-margen-tint")}>
                <div className={cn("h-full rounded-full transition-all duration-700", paid ? "bg-sats w-full" : part ? "bg-[#f0b429]" : "w-0")}
                  style={part ? { width: `${(Number(p.paid_cur) / Number(p.amount)) * 100}%` } : undefined} />
              </div>
              <p className="text-[10.5px] text-ink-soft mt-1 text-center">
                {paid ? t("o_paid") : part ? t("o_partial") : failed ? t("o_failed") : t("o_pending")}
              </p>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between text-[13px]">
        <span className="text-ink-soft">{t("paid_total")} <b className="text-ink num">{fmtUsd(num(p.total_paid), loc)}</b> {t("of")} {fmtUsd(amount * p.count, loc)}</span>
        {p.status === "Active" && <span className="font-semibold">{left ? t("next_in", { t: left }) : t("due_now")}</span>}
      </div>

      {p.status === "Active" && p.last === "Partial" && (
        <p className="text-[12.5px] rounded-xl bg-butter px-3 py-2">{t("partial_hint", { x: fmtUsd(num(p.amount - p.paid_cur), loc) })}</p>
      )}
      {p.status === "Active" && p.last === "Failed" && <p className="text-[12.5px] rounded-xl bg-margen-tint px-3 py-2">{t("failed_hint")}</p>}

      {isPix && payouts && payouts.length > 0 && (
        <div className="rounded-xl bg-pix-tint px-3 py-2 space-y-1">
          <p className="text-[12px] font-semibold text-[#0b7c70]">{t("pix_out")}</p>
          {payouts.map((po, i) => (
            <div key={i} className="flex justify-between text-[12.5px]">
              <span>#{po.n} · {po.brl.toLocaleString(loc, { style: "currency", currency: "BRL" })}{po.partial ? ` · ${t("pix_partial")}` : ""}</span>
              <span className={po.status === "REFUNDED" ? "text-margen font-semibold" : "font-semibold"}>{t(po.status)}</span>
            </div>
          ))}
        </div>
      )}

      {p.status === "Active" && (
        <div className="flex gap-2">
          {!left && <Button size="sm" variant="soft" className="flex-1" disabled={busy} onClick={() => act(t("collect_now"), call(M.rinde, "collect", [v.u32(p.id)]))}>{t("collect_now")}</Button>}
          {!incoming && !compact && w.address === p.payer && (
            <Button size="sm" variant="ghost" className="text-margen" disabled={busy} onClick={() => act(t("cancel"), call(M.rinde, "cancel", [v.u32(p.id)]))}>{t("cancel")}</Button>
          )}
        </div>
      )}
    </Card>
  );
}

export function Plans() {
  const { t } = useI18n();
  const { s } = useRinde();
  const [open, setOpen] = useState(false);
  return (
    <Screen>
      <Title art={<Art name="libreta" size={84} />}>{t("plans")}</Title>
      <Button className="w-full" size="lg" onClick={() => setOpen(true)}>+ {t("new_plan")}</Button>
      {s.out.length === 0 && <p className="text-ink-soft text-center py-6">{t("no_plans")}</p>}
      {s.out.map((p) => <PlanCard key={p.id} p={p} />)}
      {s.inc.length > 0 && <>
        <Label className="pt-2 font-semibold text-[15px] text-ink">{t("incoming")}</Label>
        {s.inc.map((p) => <PlanCard key={"i" + p.id} p={p} incoming />)}
      </>}
      <NewPlan open={open} onOpenChange={setOpen} />
    </Screen>
  );
}

const PERIODS = { min: 60, day: 86_400, month: 2_592_000 } as const;

function NewPlan({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t, lang } = useI18n();
  const w = useWallet();
  const { M, act, call, busy } = useRinde();
  const [dest, setDest] = useState<"pix" | "stellar">("pix");
  const [to, setTo] = useState("");
  const [amt, setAmt] = useState("40");
  const [n, setN] = useState("3");
  const [per, setPer] = useState<keyof typeof PERIODS>("month");
  const [memo, setMemo] = useState("");
  const pixOk = dest === "pix" && to.trim().length >= 3 && M.id === "tusd";
  const ok = (pixOk || (dest === "stellar" && /^G[A-Z2-7]{55}$/.test(to.trim()))) && Number(amt) > 0 && Number(n) >= 1 && Number(n) <= 60;
  const go = async () => {
    let payee = to.trim(), m = (memo || "cuota").slice(0, 64);
    if (dest === "pix") { payee = PIX_DEPOSIT; m = await pixMemo(to); }
    else if (!(await hasTrust(payee, MARKETS[M.id].asset))) { toast.error(t("payee_no_trust")); return; }
    const r = await act(t("create"), call(M.rinde, "create_plan", [
      v.addr(w.address!), v.addr(payee), v.i128(toUnits(amt)), v.u64(PERIODS[per]), v.u32(Number(n)),
      v.u64(Math.floor(Date.now() / 1000) + 15), v.str(m),
    ]));
    if (r && dest === "pix") await registerPixPlan(Number(r.result), to.trim()).catch((e) => toast.error(String(e.message)));
    if (r) onOpenChange(false);
  };
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t("new_plan")} art={<Art name="libreta" size={52} />}>
      <div><Label className="mb-1.5">{t("dest")}</Label>
        <Chips value={dest} onChange={(d) => { setDest(d); setTo(""); }} options={[{ id: "pix", label: t("dest_pix") }, { id: "stellar", label: t("dest_stellar") }]} />
      </div>
      {dest === "pix"
        ? <Field label={t("pix_key")} value={to} onChange={setTo} placeholder={t("pix_key_ph")} />
        : <Field label={t("to")} value={to} onChange={setTo} placeholder={t("to_ph")} mono />}
      <div className="grid grid-cols-2 gap-2">
        <Field label={t("amount")} value={amt} onChange={setAmt} inputMode="decimal" suffix={M.symbol} />
        <Field label={t("count")} value={n} onChange={setN} inputMode="numeric" />
      </div>
      <div><Label className="mb-1.5">{t("every")}</Label>
        <Chips value={per} onChange={setPer} options={[{ id: "min", label: t("per_min") }, { id: "day", label: t("per_day") }, { id: "month", label: t("per_month") }]} />
      </div>
      {dest === "stellar" && <Field label={t("memo")} value={memo} onChange={setMemo} placeholder={t("memo_ph")} />}
      {dest === "pix" && <p className="text-[12.5px] text-ink-soft">{t("pix_plan_note")}</p>}
      <Button size="lg" className="w-full" disabled={!ok || busy} onClick={go}>
        {t("create")} · {fmtUsd(Number(amt || 0), locale(lang))} × {n}
      </Button>
    </Sheet>
  );
}
