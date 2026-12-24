import { useEffect, useState } from "react";
import { Link } from "wouter";
import { Sparkles, X } from "lucide-react";
import {
  PATCH_NOTE_KIND_LABEL,
  formatPatchNoteDate,
  latestPatchNote,
  patchNoteSeenKey,
} from "@/lib/patch-notes";
import {
  CHRISTMAS_CLOSED_EVENT,
  caduFullSrc,
  christmasGreetingPending,
} from "@/lib/christmas";

function wasSeen(releaseId: string) {
  try {
    return localStorage.getItem(patchNoteSeenKey(releaseId)) === "seen";
  } catch {
    return false;
  }
}

function markSeen(releaseId: string) {
  try {
    localStorage.setItem(patchNoteSeenKey(releaseId), "seen");
  } catch {
    // ignore
  }
}

export function WhatsNewModal() {
  const release = latestPatchNote();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (wasSeen(release.id)) return;

    const openIfReady = () => {
      if (christmasGreetingPending()) return;
      setOpen(true);
    };

    const timer = window.setTimeout(openIfReady, 450);
    window.addEventListener(CHRISTMAS_CLOSED_EVENT, openIfReady);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(CHRISTMAS_CLOSED_EVENT, openIfReady);
    };
  }, [release.id]);

  function handleClose() {
    markSeen(release.id);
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
        className="relative z-[1] flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border bg-card text-card-foreground shadow-[0_28px_80px_rgba(10,15,44,0.28)]"
      >
        <div className="relative shrink-0 overflow-hidden border-b border-border/70 bg-muted/30 px-5 pb-3 pt-5 sm:px-7 sm:pb-4 sm:pt-6">
          <button
            type="button"
            onClick={handleClose}
            className="absolute right-3 top-3 inline-flex h-9 w-9 items-center justify-center rounded-full text-muted-foreground transition hover:bg-background hover:text-foreground"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-end gap-3 sm:gap-5">
            <div className="relative shrink-0">
              <span className="whats-new-glow absolute left-1/2 top-[48%] h-36 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/25 blur-2xl" />
              <img
                src={caduFullSrc()}
                alt="Cadu"
                className="relative z-[1] h-[168px] w-auto max-w-[124px] object-contain object-bottom sm:h-[188px] sm:max-w-[140px]"
                draggable={false}
              />
            </div>
            <div className="min-w-0 flex-1 pb-1 sm:pb-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" />
                Novidade · {formatPatchNoteDate(release.date)}
              </span>
              <h2 id="whats-new-title" className="mt-2 text-2xl font-extrabold tracking-tight text-foreground sm:text-[1.7rem]">
                {release.title}
              </h2>
              <p className="mt-1.5 text-sm leading-6 text-muted-foreground">
                Oi! Sou o Cadu. {release.summary}
              </p>
            </div>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4 sm:px-7">
          <ul className="space-y-2">
            {release.items.map((item) => (
              <li
                key={item.text}
                className="rounded-2xl border border-border/70 bg-muted/30 px-3.5 py-2.5"
              >
                <p className="text-[10px] font-semibold uppercase tracking-[0.08em] text-primary">
                  {PATCH_NOTE_KIND_LABEL[item.kind]}
                </p>
                <p className="mt-1 text-sm leading-6 text-foreground">{item.text}</p>
              </li>
            ))}
          </ul>
        </div>

        <div className="flex shrink-0 flex-col gap-2 border-t border-border/70 px-5 py-4 sm:flex-row sm:px-7">
          <Link href="/novidades" onClick={handleClose} className="sm:flex-1">
            <span className="inline-flex h-11 w-full items-center justify-center rounded-xl border border-border bg-background px-4 text-sm font-semibold text-foreground transition hover:bg-muted">
              Ver todas as novidades
            </span>
          </Link>
          <button
            type="button"
            onClick={handleClose}
            className="inline-flex h-11 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 sm:flex-1"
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
