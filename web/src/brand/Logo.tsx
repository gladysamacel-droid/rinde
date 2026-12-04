import { cn } from "@/lib/utils";

/** App mark: a green tile with a coin and a sprout growing out of it — money that grows. */
export function LogoMark({ size = 36, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" className={className} aria-hidden>
      <defs>
        <linearGradient id="rm" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34E0A1" /><stop offset=".55" stopColor="#0E9F6E" /><stop offset="1" stopColor="#06754F" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="40" height="40" rx="12" fill="url(#rm)" />
      <ellipse cx="24" cy="34" rx="10" ry="4.2" fill="#0F1F17" opacity=".9" />
      <ellipse cx="24" cy="32.4" rx="10" ry="4.2" fill="#FFD66B" />
      <path d="M24 31V18" stroke="#F2FFF8" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M24 22c0-4 3-6.5 7.5-6.5 0 4-3 6.5-7.5 6.5Z" fill="#F2FFF8" />
      <path d="M24 25.5c0-3.2-2.4-5.2-6-5.2 0 3.2 2.4 5.2 6 5.2Z" fill="#C9F7E2" />
      <ellipse cx="15" cy="9" rx="7" ry="2" fill="#fff" opacity=".35" />
    </svg>
  );
}

export function Wordmark({ className, light }: { className?: string; light?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 select-none", className)}>
      <LogoMark size={30} />
      <span className={cn("text-[22px] font-extrabold tracking-[-0.04em] leading-none", light ? "text-paper" : "text-ink")}>
        rinde<span className="text-sats">.</span>
      </span>
    </span>
  );
}
