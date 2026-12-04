import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import { Slot } from "radix-ui"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 font-semibold whitespace-nowrap transition-all outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring/40 disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        // Fiado primary: 3D bitcoin-orange button with a 4px darker edge, ink label
        default: "press bg-sats text-[#1a0d00] border-b-4 border-sats-edge shadow-[var(--shadow-sats)] hover:brightness-105",
        ink: "bg-ink text-paper shadow-[0_6px_14px_rgba(var(--shadow-tint),.22)] hover:opacity-90 active:translate-y-px",
        dolar: "press bg-dolar text-white border-b-4 border-[#0c6b45] hover:brightness-105",
        soft: "bg-card text-ink shadow-[var(--shadow-soft)] hover:bg-paper-2 active:translate-y-px",
        outline: "border-[1.5px] border-ink bg-transparent text-ink hover:bg-ink/5",
        secondary: "bg-paper-2 text-ink hover:bg-paper-2/70",
        destructive: "press bg-margen text-white border-b-4 border-[#b3262b]",
        ghost: "text-ink hover:bg-ink/5",
        link: "text-renglon underline-offset-4 hover:underline",
      },
      size: {
        default: "h-12 rounded-2xl px-5 text-[15px]",
        sm: "h-10 rounded-full px-4 text-sm",
        xs: "h-8 rounded-full px-3 text-xs [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-14 rounded-2xl px-6 text-[17px]",
        icon: "size-11 rounded-full",
        "icon-sm": "size-9 rounded-full",
        "icon-xs": "size-7 rounded-full",
        "icon-lg": "size-12 rounded-full",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  asChild = false,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }) {
  const Comp = asChild ? Slot.Root : "button"

  return (
    <Comp
      data-slot="button"
      data-variant={variant}
      data-size={size}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
