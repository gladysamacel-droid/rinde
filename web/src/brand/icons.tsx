import type { SVGProps } from "react";

/*
  Fiado icon system
  1) Line icons (UI, tab bar, buttons): 24px grid, 1.75 stroke, round caps. Each one carries a small
     "notebook" detail (a rule, a stitch, a corner fold) so the set reads as ours, not generic.
  2) Clay illustrations (heroes, empty states, ≥ 56px): glossy SVG objects with a soft top-left light
     and a tinted contact shadow. Bitcoin orange, dollar mint and rule blue only.
*/

type P = SVGProps<SVGSVGElement> & { size?: number };
const base = (size = 24, p: P) => ({
  width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
  strokeWidth: 1.75, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, ...p,
});

export const IconHome = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 10.5 12 4l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" /></svg>
);
/** The libreta: a notebook with a stitched spine and a ₿ tab */
export const IconLibreta = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="5" y="3.5" width="13" height="17" rx="2" />
    <path d="M8 3.5v17" strokeDasharray="1.6 2.2" />
    <path d="M11 9h4.5M11 12.5h4.5M11 16h2.5" />
    <path d="M18 7h1.5a.5.5 0 0 1 .5.5v3a.5.5 0 0 1-.5.5H18" />
  </svg>
);
/** Pay: a dollar note sliding out of the notebook */
export const IconPay = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <rect x="3" y="6.5" width="15" height="10" rx="2" />
    <circle cx="10.5" cy="11.5" r="2.2" />
    <path d="M18 9.5h1.8a1.2 1.2 0 0 1 1.2 1.2v5.6A2.7 2.7 0 0 1 18.3 19H7" />
  </svg>
);
/** Collect: a QR corner with a shop awning */
export const IconCollect = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16" />
    <rect x="8" y="8" width="3" height="3" rx=".6" /><rect x="13" y="8" width="3" height="3" rx=".6" />
    <rect x="8" y="13" width="3" height="3" rx=".6" /><path d="M13 13h3v3" />
  </svg>
);
/** Save: piggy with a coin slot shaped like a rule */
export const IconSave = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M5 11.5C5 8.5 8 6.5 12 6.5c3.6 0 6.4 1.7 7 4.2l1.5.4v3l-1.7.5A6 6 0 0 1 16 17.5V19.5h-2.2v-1.3c-1.1.2-2.4.2-3.6 0v1.3H8V17.2A5.7 5.7 0 0 1 5 11.5Z" />
    <path d="M10.5 9h3" /><circle cx="16" cy="10.8" r=".4" fill="currentColor" />
  </svg>
);
/** More: three notebook rules */
export const IconMore = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M5 7h14M5 12h14M5 17h9" /><circle cx="18" cy="17" r="1" fill="currentColor" /></svg>
);
/** Guard: shield with a margin line */
export const IconGuard = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M12 3.5 19 6v5.5c0 4.3-3 7.5-7 9-4-1.5-7-4.7-7-9V6z" /><path d="m9 12 2.2 2.2L15.5 10" />
  </svg>
);
/** Liquidate: a gavel tapping a rule */
export const IconGavel = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="m13.5 4.5 6 6M11 7l6 6M12.2 5.8l-3.7 3.7 6 6 3.7-3.7M10.5 11.5 4 18" /><path d="M3 21h9" />
  </svg>
);
export const IconChart = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 19h16" /><path d="m5 15 4-4 3 2.5L18.5 7" /><path d="M15 7h3.5v3.5" /></svg>
);
export const IconBitcoin = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M10 7.5v9M12.5 7.5v1.2M12.5 15.3v1.2M9 8.7h4.2a1.8 1.8 0 0 1 0 3.6H9m0 0h4.7a1.9 1.9 0 0 1 0 3.8H9" />
  </svg>
);
export const IconDollar = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <circle cx="12" cy="12" r="8.5" /><path d="M14.6 9.2c-.4-.9-1.4-1.5-2.6-1.5-1.5 0-2.6.8-2.6 2s1.1 1.7 2.6 2 2.7.9 2.7 2.1-1.2 2-2.7 2c-1.3 0-2.3-.6-2.7-1.6M12 6.3v1.4M12 16.3v1.4" />
  </svg>
);
export const IconGlobe = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.4 2.3 3.5 5.2 3.5 8.5s-1.1 6.2-3.5 8.5c-2.4-2.3-3.5-5.2-3.5-8.5S9.6 5.8 12 3.5Z" /></svg>
);
export const IconPalette = ({ size, ...p }: P) => (
  <svg {...base(size, p)}>
    <path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.1 0 1.7-.8 1.4-1.8-.4-1.2.3-2.2 1.6-2.2h1.8a3.7 3.7 0 0 0 3.7-3.8C20.5 7.6 16.7 3.5 12 3.5Z" />
    <circle cx="8" cy="11" r="1" fill="currentColor" /><circle cx="11" cy="7.6" r="1" fill="currentColor" /><circle cx="15.2" cy="8.4" r="1" fill="currentColor" />
  </svg>
);
export const IconArrow = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M5 12h14M13 6l6 6-6 6" /></svg>
);
export const IconWallet = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H17v3" /><rect x="4" y="8" width="16" height="11" rx="2.5" /><path d="M16 13.5h1.5" /></svg>
);
export const IconMail = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="3.5" y="5.5" width="17" height="13" rx="2.5" /><path d="m4.5 7 7.5 6 7.5-6" /></svg>
);
export const IconCopy = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><rect x="8" y="8" width="12" height="12" rx="2.5" /><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" /></svg>
);
export const IconOut = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h10" /></svg>
);
export const IconDownload = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" /></svg>
);
export const IconRefresh = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M19.5 12A7.5 7.5 0 1 1 17 6.4" /><path d="M19.5 4.5v4h-4" /></svg>
);
export const IconBack = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="M15 5l-7 7 7 7" /></svg>
);
export const IconCheck = ({ size, ...p }: P) => (
  <svg {...base(size, p)}><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>
);

/* ---------- 3D illustrations ----------
   AI renders (Seedream 5.5, one shared prompt so light and material match), background removed with
   BiRefNet v2, cut and given a warm contact shadow by scripts/cut_icons.py. 384px WebP, ~30 KB each. */

type C = { size?: number; className?: string };
const clay = (name: string, alt: string) => ({ size = 96, className }: C) => (
  <img src={`/brand/${name}.webp`} alt={alt} width={size} height={size} draggable={false}
    className={className} style={{ width: size, height: size, objectFit: "contain" }} />
);

export const ClayLibreta = clay("libreta", "Libreta");
export const ClayCoin = clay("coin", "Bitcoin");
export const ClayDollar = clay("dollar", "Dólar");
export const ClayShield = clay("shield", "Guardián");
export const ClayPiggy = clay("piggy", "Ahorro");
export const ClayShop = clay("shop", "Tienda");
export const ClayGavel = clay("gavel", "Cobro");
export const ClayChart = clay("chart", "Precio");
