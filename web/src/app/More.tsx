import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { useI18n, LANGS } from "@/lib/i18n";
import { useWallet } from "@/lib/wallet";
import { useRinde } from "@/lib/rinde";
import { MARKETS, FAUCET, TUSD, API, BLEND_POOL, num, short } from "@/lib/stellar";
import { IconGlobe, IconOut, IconCopy } from "@/brand/icons";
import { Card, Screen, Title, Chips } from "./kit";

export function More() {
  const { t, lang, setLang } = useI18n();
  const w = useWallet();
  const { M, s } = useRinde();
  const links: [string, string][] = [
    ["rinde (TUSD)", MARKETS.tusd.rinde], ["rinde (USDC Circle)", MARKETS.usdc.rinde], ["rinde (Blend USDC → Blend pool)", MARKETS.blend.rinde], ["Blend pool (testnet)", BLEND_POOL], ["faucet", FAUCET], ["faucet (Blend USDC)", MARKETS.blend.faucet!], ["TUSD SAC", TUSD.sac],
  ];
  return (
    <Screen>
      <Title>{t("more")}</Title>
      {w.address && (
        <Card className="flex items-center gap-3">
          <div className="size-11 rounded-full bg-sats-tint text-sats-edge flex items-center justify-center font-bold">{(w.label ?? "W")[0].toUpperCase()}</div>
          <div className="min-w-0 flex-1">
            <p className="font-semibold truncate">{w.label}</p>
            <p className="font-mono text-[12px] text-ink-soft">{short(w.address)}</p>
          </div>
          <Button variant="ghost" size="icon-sm" onClick={() => { navigator.clipboard.writeText(w.address!); toast.success(t("copied")); }}><IconCopy size={18} /></Button>
          <Button variant="ghost" size="icon-sm" onClick={() => w.disconnect?.()}><IconOut size={18} /></Button>
        </Card>
      )}
      <Card className="space-y-3">
        <div className="flex items-center gap-2 font-semibold"><IconGlobe size={20} />{t("language")}</div>
        <Chips value={lang} onChange={setLang} options={LANGS.map((l) => ({ id: l.id, label: l.label }))} />
      </Card>
      <Card tone="ink" className="space-y-1.5 text-[13px]">
        <p className="font-semibold text-[15px] mb-1">{t("contracts")}</p>
        {links.map(([n, id]) => (
          <a key={n} href={`https://stellar.expert/explorer/testnet/contract/${id}`} target="_blank" className="flex justify-between opacity-90 hover:opacity-100">
            <span>{n}</span><span className="font-mono opacity-70">{short(id)} ↗</span>
          </a>
        ))}
        <a href={API} target="_blank" className="flex justify-between opacity-90"><span>keeper + Abroad PIX (Worker)</span><span>↗</span></a>
        <a href="https://github.com/gladysamacel-droid/rinde" target="_blank" className="flex justify-between pt-1 text-sats"><span>GitHub</span><span>↗</span></a>
        <p className="opacity-60 pt-1">{M.symbol} · APY {(s.apy ?? 0) / 100} % · liquidez ${num(s.liquidity).toLocaleString()} · {t("testnet")}</p>
      </Card>
    </Screen>
  );
}
