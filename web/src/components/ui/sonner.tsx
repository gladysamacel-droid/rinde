import { Toaster as Sonner } from "sonner";

export function Toaster() {
  return (
    <Sonner
      position="top-center"
      toastOptions={{
        classNames: {
          toast: "!rounded-2xl !bg-card !text-ink !border-border !shadow-[var(--shadow-soft)] !font-sans",
          description: "!text-ink-soft",
          actionButton: "!bg-ink !text-paper !rounded-full",
        },
      }}
    />
  );
}
