import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerDescription } from "@/components/ui/drawer";

export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-5 pb-32 pt-2 space-y-5 animate-in fade-in slide-in-from-bottom-2 duration-300", className)}>{children}</div>;
}

export function Title({ children, sub, art }: { children: ReactNode; sub?: ReactNode; art?: ReactNode }) {
  return (
    <div className="flex items-end justify-between gap-3 pt-2">
      <div>
        <h1 className="text-[30px] font-semibold leading-[1.05] tracking-[-0.035em]">{children}</h1>
        {sub && <p className="text-ink-soft text-[14px] mt-1">{sub}</p>}
      </div>
      {art && <div className="float -mb-2 shrink-0">{art}</div>}
    </div>
  );
}

export function Card({ children, className, tone }: { children: ReactNode; className?: string; tone?: "mint" | "sky" | "butter" | "peach" | "pix" | "ink" }) {
  const tones = { mint: "bg-dolar-tint", sky: "bg-sky", butter: "bg-butter", peach: "bg-peach", pix: "bg-pix-tint", ink: "bg-ink text-paper" } as const;
  return <div className={cn("rounded-[24px] p-4", tone ? tones[tone] : "bg-card shadow-[var(--shadow-soft)]", className)}>{children}</div>;
}

export function Label({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-[13px] text-ink-soft", className)}>{children}</p>;
}

export function Sheet({ open, onOpenChange, title, description, art, children }: {
  open: boolean; onOpenChange: (o: boolean) => void; title: string; description?: string; art?: ReactNode; children: ReactNode;
}) {
  return (
    <Drawer open={open} onOpenChange={onOpenChange}>
      <DrawerContent className="mx-auto max-w-[430px] rounded-t-[28px] bg-paper border-0">
        <DrawerHeader className="text-left flex-row items-center gap-3">
          {art}
          <div>
            <DrawerTitle className="text-[22px] font-semibold tracking-tight">{title}</DrawerTitle>
            {description && <DrawerDescription className="text-ink-soft">{description}</DrawerDescription>}
          </div>
        </DrawerHeader>
        <div className="px-4 pb-8 space-y-4 max-h-[70dvh] overflow-y-auto">{children}</div>
      </DrawerContent>
    </Drawer>
  );
}

export function Field({ label, value, onChange, suffix, placeholder, mono, inputMode, className }: {
  label: string; value: string; onChange: (v: string) => void; suffix?: ReactNode; placeholder?: string; mono?: boolean;
  inputMode?: "decimal" | "text" | "numeric"; className?: string;
}) {
  return (
    <label className={cn("block rounded-2xl bg-card shadow-[var(--shadow-soft)] px-4 pt-2.5 pb-2 focus-within:ring-2 focus-within:ring-sats/40", className)}>
      <span className="text-[12px] text-ink-soft">{label}</span>
      <span className="flex items-center gap-2">
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} inputMode={inputMode}
          className={cn("w-full bg-transparent outline-none text-[17px] font-medium placeholder:text-ink-soft/60 py-1", mono && "font-mono text-[14px]")} />
        {suffix && <span className="text-sm font-semibold text-ink-soft shrink-0">{suffix}</span>}
      </span>
    </label>
  );
}

export function Chips<T extends string>({ value, options, onChange }: { value: T; options: { id: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-full bg-paper-2 p-1">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)}
          className={cn("flex-1 h-9 rounded-full text-[14px] font-semibold transition-colors", o.id === value ? "bg-ink text-paper shadow" : "text-ink-soft")}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type Tone = "ok" | "warn" | "bad" | "idle" | "pix";
export function Pill({ tone, children, className }: { tone: Tone; children: ReactNode; className?: string }) {
  const c = { ok: "bg-dolar-tint text-sats-edge", warn: "bg-butter text-[#8a5a00]", bad: "bg-margen-tint text-margen", idle: "bg-paper-2 text-ink-soft", pix: "bg-pix-tint text-[#0b7c70]" }[tone];
  return <span className={cn("inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold whitespace-nowrap", c, className)}><i className="size-1.5 rounded-full bg-current" />{children}</span>;
}

/** Money ticker: big dollars, the fast-moving decimals small — you can see it earn. */
export function Ticker({ value, loc, className }: { value: number; loc: string; className?: string }) {
  const [i, d] = value.toFixed(7).split(".");
  return (
    <span className={cn("num ticker tabular-nums", className)}>
      ${Number(i).toLocaleString(loc)}<span>{loc.startsWith("en") ? "." : ","}{d.slice(0, 2)}</span><small>{d.slice(2)}</small>
    </span>
  );
}

export const Art = ({ name, size = 72, className }: { name: string; size?: number; className?: string }) => (
  <img src={`/brand/${name}.webp`} alt="" width={size} height={size} draggable={false} className={className} style={{ width: size, height: size, objectFit: "contain" }} />
);
