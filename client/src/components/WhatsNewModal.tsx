import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";

/** Campanha “EasyCare de cara nova” — ativa até sexta, 01/01/2027 (fim do dia BRT). */
export const WHATS_NEW_KEY = "easycare.whatsnew.cara-nova-v2";
export const WHATS_NEW_EXPIRES_AT = new Date("2027-01-02T02:59:59.000Z"); // 23:59 BRT de 01/01/2027

function isCampaignActive(now = new Date()) {
  return now.getTime() <= WHATS_NEW_EXPIRES_AT.getTime();
}

function wasDismissed() {
  try {
    return localStorage.getItem(WHATS_NEW_KEY) === "dismissed";
  } catch {
    return false;
  }
}

function dismissCampaign() {
  try {
    localStorage.setItem(WHATS_NEW_KEY, "dismissed");
    const maxAge = Math.max(0, Math.floor((WHATS_NEW_EXPIRES_AT.getTime() - Date.now()) / 1000));
    document.cookie = `easycare_whatsnew=dismissed; path=/; max-age=${maxAge}; SameSite=Lax`;
  } catch {
    // ignore
  }
}

export function WhatsNewModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isCampaignActive()) return;
    if (wasDismissed()) return;
    const timer = window.setTimeout(() => setOpen(true), 450);
    return () => window.clearTimeout(timer);
  }, []);

  function handleClose() {
    dismissCampaign();
    setOpen(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center p-3 sm:items-center sm:p-6">
      <button
        type="button"
        className="absolute inset-0 bg-[#0A0F2C]/45 backdrop-blur-[2px]"
        aria-label="Fechar novidades"
        onClick={handleClose}
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="whats-new-title"
        className="relative z-[1] w-full max-w-lg overflow-hidden rounded-3xl border border-[#D8E7F5] bg-white shadow-[0_28px_80px_rgba(10,15,44,0.28)]"
      >
        <div className="relative overflow-hidden bg-[linear-gradient(135deg,#EFF6FF_0%,#F8FBFF_45%,#FFFFFF_100%)] px-5 pb-2 pt-5 sm:px-7 sm:pt-6">
          <button
            type="button"
            onClick={handleClose}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-slate-400 transition hover:bg-white hover:text-slate-700"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-end gap-3 sm:gap-5">
            <div className="relative shrink-0">
              <span className="whats-new-glow absolute left-1/2 top-[48%] h-36 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#1F6FEB]/28 blur-2xl" />
              <img
                src="/brand/cadu-full-cut.png?v=1"
                alt="Cadu"
                className="relative z-[1] h-[188px] w-auto max-w-[118px] object-contain object-bottom drop-shadow-[0_14px_24px_rgba(10,30,70,0.22)] sm:h-[210px] sm:max-w-[132px]"
                draggable={false}
              />
            </div>
            <div className="min-w-0 flex-1 pb-4 sm:pb-6">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#BFD8F6] bg-white/90 px-2.5 py-1 text-[11px] font-semibold text-[#0B5CAB]">
                <Sparkles className="h-3.5 w-3.5" />
                Novidade
              </span>
              <h2 id="whats-new-title" className="mt-2 text-2xl font-extrabold tracking-tight text-[#0A0F2C] sm:text-[1.7rem]">
                EasyCare de cara nova
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-[#53657A]">
                Oi! Sou o Cadu. A gente renovou o sistema pra ficar mais claro, rápido e fácil de usar no dia a dia.
              </p>
            </div>
          </div>
        </div>

        <div className="space-y-3 px-5 py-4 sm:px-7 sm:py-5">
          <ul className="space-y-2 text-sm leading-6 text-[#3F5168]">
            <li className="rounded-2xl border border-[#E8EEF5] bg-[#F8FBFF] px-3.5 py-2.5">
              Telas e fluxos mais organizados pra você achar tudo mais rápido.
            </li>
            <li className="rounded-2xl border border-[#E8EEF5] bg-[#F8FBFF] px-3.5 py-2.5">
              Ajustes em Escalas, Farmácia, Prontuário, Financeiro e mais.
            </li>
            <li className="rounded-2xl border border-[#E8EEF5] bg-[#F8FBFF] px-3.5 py-2.5">
              E eu fico por aqui no cantinho pra te ajudar no suporte quando precisar.
            </li>
          </ul>

          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-11 w-full items-center justify-center rounded-xl bg-[#1F6FEB] px-4 text-sm font-semibold text-white transition hover:bg-[#0B5CAB]"
          >
            Show, Cadu! Entendi
          </button>
        </div>

        <style>{`
          @keyframes whats-new-glow {
            0%, 100% { opacity: 0.45; transform: translate(-50%, -50%) scale(0.92); }
            50% { opacity: 1; transform: translate(-50%, -50%) scale(1.12); }
          }
          @media (prefers-reduced-motion: no-preference) {
            .whats-new-glow {
              animation: whats-new-glow 2s ease-in-out infinite;
            }
          }
        `}</style>
      </div>
    </div>
  );
}
