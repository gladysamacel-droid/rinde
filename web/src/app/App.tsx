import { useEffect, useState } from "react";
import { Toaster } from "@/components/ui/sonner";
import { Button } from "@/components/ui/button";
import { useI18n, LANGS } from "@/lib/i18n";
import { useWallet } from "@/lib/wallet";
import { useRinde } from "@/lib/rinde";
import { Wordmark } from "@/brand/Logo";
import { IconHome, IconLibreta, IconPay, IconMore, IconArrow, IconWallet } from "@/brand/icons";
import { cn } from "@/lib/utils";
import { Home } from "./Home";
import { Plans } from "./Plans";
import { Pix } from "./Pix";
import { More } from "./More";
import { Art, Sheet } from "./kit";

export type Tab = "home" | "plans" | "pix" | "more";

export default function App() {
  const w = useWallet();
  const [tab, setTab] = useState<Tab>("home");
  return (
    <div className="min-h-dvh bg-paper-2 flex justify-center">
      <div className="relative w-full max-w-[430px] min-h-dvh bg-paper flex flex-col shadow-[0_0_60px_rgba(0,0,0,.08)]">
        {!w.address ? <Onboarding /> : (
          <>
            <TopBar />
            <main className="flex-1">
              {tab === "home" && <Home go={setTab} />}
              {tab === "plans" && <Plans />}
              {tab === "pix" && <Pix />}
              {tab === "more" && <More />}
            </main>
            <BottomNav tab={tab} setTab={setTab} />
          </>
        )}
        <Toaster />
      </div>
    </div>
  );
}

export function Story({ compact }: { compact?: boolean }) {
  const { t } = useI18n();
  const slides = [
    { art: "piggy", title: t("s1_t"), body: t("s1_b") },
    { art: "shop", title: t("s2_t"), body: t("s2_b") },
    { art: "dollar", title: t("s3_t"), body: t("s3_b") },
  ];
  const [i, setI] = useState(0);
  useEffect(() => { if (compact) return; const id = setInterval(() => setI((x) => (x + 1) % 3), 4200); return () => clearInterval(id); }, [compact]);
  if (compact) return (
    <div className="space-y-3">
      {slides.map((s, k) => (
        <div key={k} className="flex items-center gap-3 rounded-2xl bg-card p-3 shadow-[var(--shadow-soft)]">
          <Art name={s.art} size={56} />
          <div><p className="font-semibold">{k + 1}. {s.title}</p><p className="text-[13px] text-ink-soft">{s.body}</p></div>
        </div>
      ))}
    </div>
  );
  const s = slides[i];
  return (
    <div className="text-center">
      <div key={i} className="animate-in fade-in zoom-in-95 duration-500">
        <Art name={s.art} size={180} className="mx-auto float drop-shadow-xl" />
        <h2 className="mt-4 text-[30px] font-bold leading-tight tracking-[-0.03em]">{s.title}</h2>
        <p className="mt-2 text-[16px] opacity-85 max-w-[300px] mx-auto">{s.body}</p>
      </div>
      <div className="mt-5 flex justify-center gap-1.5">
        {slides.map((_, k) => <button key={k} onClick={() => setI(k)} className={cn("h-1.5 rounded-full transition-all", k === i ? "w-6 bg-current" : "w-1.5 bg-current/35")} />)}
      </div>
    </div>
  );
}

function Onboarding() {
  const { t, lang, setLang } = useI18n();
  const w = useWallet();
  return (
    <div className="relative flex-1 flex flex-col overflow-hidden" style={{ background: "linear-gradient(160deg,var(--hero-from),var(--hero-to))", color: "var(--hero-ink)" }}>
      <div className="flex items-center justify-between px-6 pt-[max(env(safe-area-inset-top),18px)]">
        <Wordmark light />
        <div className="flex rounded-full bg-white/15 p-1 text-[12px] font-semibold">
          {LANGS.map((l) => (
            <button key={l.id} onClick={() => setLang(l.id)} className={cn("h-7 px-2.5 rounded-full", lang === l.id && "bg-white text-[#0a7d57]")}>{l.id.toUpperCase()}</button>
          ))}
        </div>
      </div>
      <p className="px-6 mt-3 text-[15px] font-medium opacity-90">{t("tagline")}</p>
      <div className="relative flex-1 flex flex-col justify-center px-6"><Story /></div>
      <div className="relative rounded-t-[34px] bg-paper text-ink px-6 pt-6 pb-[max(env(safe-area-inset-bottom),24px)] space-y-3 shadow-[0_-10px_30px_rgba(0,40,20,.18)]">
        <Button size="lg" className="w-full !h-16 flex-col !gap-0" onClick={w.startDemo}>
          <span className="flex items-center gap-2">{t("start_demo")} <IconArrow /></span>
          <span className="text-[12px] font-medium opacity-75">{t("start_demo_sub")} · {t("testnet")}</span>
        </Button>
        <Button variant="outline" size="sm" className="w-full" onClick={() => w.connectKit().catch(() => {})}><IconWallet size={16} />{t("login_wallet")}</Button>
        <p className="text-center text-[12px] text-ink-soft">Stellar · Soroban · Caatinga · Abroad (PIX)</p>
      </div>
    </div>
  );
}

function TopBar() {
  const { t } = useI18n();
  const { mk, setMk } = useRinde();
  const [how, setHow] = useState(false);
  return (
    <header className="sticky top-0 z-20 flex items-center justify-between px-5 pt-[max(env(safe-area-inset-top),14px)] pb-3 bg-paper/85 backdrop-blur">
      <Wordmark />
      <div className="flex items-center gap-2">
        <button onClick={() => setHow(true)} aria-label={t("how")} className="size-9 rounded-full bg-card shadow-[var(--shadow-soft)] font-bold text-ink-soft">?</button>
        <div className="flex rounded-full bg-card shadow-[var(--shadow-soft)] p-1" aria-label={t("market")}>
          {(["tusd", "usdc", "blend"] as const).map((m) => (
            <button key={m} onClick={() => setMk(m)} className={cn("h-7 px-3 rounded-full text-[12px] font-bold", mk === m ? "bg-ink text-paper" : "text-ink-soft")}>{m.toUpperCase()}</button>
          ))}
        </div>
      </div>
      <Sheet open={how} onOpenChange={setHow} title={t("how")}>
        <Story compact />
      </Sheet>
    </header>
  );
}

function BottomNav({ tab, setTab }: { tab: Tab; setTab: (t: Tab) => void }) {
  const { t } = useI18n();
  const items: { id: Tab; label: string; Icon: typeof IconHome }[] = [
    { id: "home", label: t("tab_home"), Icon: IconHome },
    { id: "plans", label: t("tab_plans"), Icon: IconLibreta },
    { id: "pix", label: t("tab_pix"), Icon: IconPay },
    { id: "more", label: t("tab_more"), Icon: IconMore },
  ];
  return (
    <nav className="fixed bottom-[max(env(safe-area-inset-bottom),14px)] left-1/2 -translate-x-1/2 z-30 w-[min(400px,calc(100%-28px))]">
      <div className="flex rounded-full bg-[var(--nav-bg)] text-[var(--nav-ink)] p-1.5 shadow-[0_14px_34px_rgba(0,30,15,.28)]">
        {items.map(({ id, label, Icon }) => (
          <button key={id} onClick={() => setTab(id)}
            className={cn("flex-1 flex flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-semibold transition-colors", tab === id ? "bg-sats text-white" : "opacity-70")}>
            <Icon size={20} />{label}
          </button>
        ))}
      </div>
    </nav>
  );
}
