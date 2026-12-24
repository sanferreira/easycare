import { useEffect, useState } from "react";
import { X } from "lucide-react";
import {
  CHRISTMAS_CLOSED_EVENT,
  CHRISTMAS_WISH,
  caduFullSrc,
  christmasGreetingPending,
  markChristmasGreetingSeen,
} from "@/lib/christmas";

export function ChristmasGreetingModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!christmasGreetingPending()) return;
    const timer = window.setTimeout(() => setOpen(true), 380);
    return () => window.clearTimeout(timer);
  }, []);

  function handleClose() {
    markChristmasGreetingSeen();
    setOpen(false);
    window.dispatchEvent(new Event(CHRISTMAS_CLOSED_EVENT));
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[86] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-[#0A0F2C]/45 backdrop-blur-[2px]"
        aria-label="Fechar mensagem de Natal"
        onClick={handleClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="christmas-greeting-title"
        className="relative z-[1] w-full max-w-lg overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-[0_28px_80px_rgba(10,15,44,0.28)]"
      >
        <div className="relative overflow-hidden border-b border-border/70 bg-muted/30 px-5 pb-4 pt-5 sm:px-7 sm:pb-5 sm:pt-6">
          <button
            type="button"
            onClick={handleClose}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background hover:text-foreground"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-end gap-3 sm:gap-5">
            <img
              src={caduFullSrc()}
              alt="Cadu com gorro de Papai Noel"
              className="h-[176px] w-auto max-w-[132px] shrink-0 object-contain object-bottom sm:h-[208px] sm:max-w-[156px]"
              draggable={false}
            />
            <div className="min-w-0 flex-1 pb-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-primary">
                O Cadu passou para desejar
              </p>
              <h2
                id="christmas-greeting-title"
                className="mt-2 text-3xl font-extrabold tracking-tight text-foreground"
              >
                Feliz Natal!
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">{CHRISTMAS_WISH}</p>
            </div>
          </div>
        </div>

        <div className="px-5 py-4 sm:px-7">
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
          >
            Obrigado, Cadu!
          </button>
        </div>
      </div>
    </div>
  );
}
