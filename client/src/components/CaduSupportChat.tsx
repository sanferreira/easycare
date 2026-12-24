import { useEffect, useMemo, useRef, useState } from "react";
import { ExternalLink, Loader2, Minus, Send, X } from "lucide-react";
import { buildSupportWhatsappUrl, supportWhatsappDisplay } from "@/lib/contact";
import {
  COOKIE_CONSENT_VERSION,
  hasCookieConsent,
} from "@/components/CookieConsentBanner";
import { cn } from "@/lib/utils";
import { caduPatchNoteReply, isPatchNoteQuestion } from "@/lib/patch-notes";
import { caduAvatarSrc, caduPeekSrc, isChristmasSeason } from "@/lib/christmas";

type CaduMessage = {
  id: number;
  role: "user" | "cadu" | "system";
  content: string;
  createdAt: string;
};

const STORAGE_KEY = "easycare.cadu.sessionId";
const MINIMIZED_KEY = "easycare.cadu.minimized";
const LOCAL_PATCH_NOTES_KEY = "easycare.cadu.localPatchNotes";

function readLocalPatchNotes(): CaduMessage[] {
  try {
    const raw = sessionStorage.getItem(LOCAL_PATCH_NOTES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CaduMessage[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalPatchNotes(messages: CaduMessage[]) {
  try {
    sessionStorage.setItem(LOCAL_PATCH_NOTES_KEY, JSON.stringify(messages));
  } catch {
    // ignore
  }
}

function mergeLocalPatchNotes(serverMessages: CaduMessage[]): CaduMessage[] {
  const local = readLocalPatchNotes();
  if (local.length === 0) return serverMessages;
  const known = new Set(serverMessages.map((item) => `${item.role}:${item.content}:${item.createdAt}`));
  const extras = local.filter((item) => !known.has(`${item.role}:${item.content}:${item.createdAt}`));
  return [...serverMessages, ...extras].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

function caduApiBase(): string {
  // Sempre same-origin por padrão (proxy /api/cadu no EasyCare).
  // Só usa URL absoluta se VITE_CADU_API_URL começar com http(s).
  const configured = String(import.meta.env.VITE_CADU_API_URL ?? "").trim().replace(/\/+$/, "");
  if (configured.startsWith("http://") || configured.startsWith("https://")) {
    return configured;
  }
  return "";
}

async function postJson<T>(path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${caduApiBase()}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body == null ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("Não consegui conectar no Cadu. Atualize a página ou fale no WhatsApp.");
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      data?.error || data?.message || `Falha ao falar com o Cadu (${response.status}).`,
    );
  }
  return data as T;
}

function renderContent(content: string) {
  const cleaned = content.replace(/\[\[relogio:[^\]]+\]\]\s*/g, "").trim();
  const parts = cleaned.split(/(https?:\/\/[^\s]+)/g);
  return parts.map((part, index) =>
    part.startsWith("http") ? (
      <a
        key={`${part}-${index}`}
        href={part}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
      >
        {part.includes("wa.me") ? "Abrir WhatsApp" : part}
        <ExternalLink className="h-3 w-3" />
      </a>
    ) : (
      <span key={`${part}-${index}`} className="whitespace-pre-wrap">
        {part}
      </span>
    ),
  );
}

function dayKey(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function formatConversationDayLabel(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const key = dayKey(date);
  if (key === dayKey(today)) return "Hoje";
  if (key === dayKey(yesterday)) return "Ontem";
  return date.toLocaleDateString("pt-BR");
}

function formatMessageTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

const QUICK_PROMPTS = [
  "O que mudou no sistema?",
  "Como faço login?",
  "Como funciona o trial de 7 dias?",
  "Como criar um plantão nas Escalas?",
  "O que o EasyCare faz?",
];

const FAREWELL_LINES = [
  "Nossa… você quer que eu suma? 😅 Desculpa te atrapalhar! Tô aqui no cantinho se precisar.",
  "Eita, minimizar? Ok ok, sumindo… Desculpa se eu tava na frente! 🙈",
  "Tá bom, vou dar um tempo. Desculpa te atrapalhar — me chama quando quiser! 👋",
];

export function CaduSupportChat() {
  const [open, setOpen] = useState(false);
  const [minimizedAway, setMinimizedAway] = useState(() => {
    if (typeof window === "undefined") return false;
    return localStorage.getItem(MINIMIZED_KEY) === "1";
  });
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CaduMessage[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [farewell, setFarewell] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const farewellTimerRef = useRef<number | null>(null);
  const page = typeof window !== "undefined" ? window.location.pathname : "/";
  const hidden = page.startsWith("/portal");

  const whatsappUrl = useMemo(
    () =>
      buildSupportWhatsappUrl(
        "Olá! Vim pelo Cadu no EasyCare e preciso de suporte humano.",
      ),
    [],
  );

  useEffect(() => {
    if (!open) return;
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, open, busy]);

  useEffect(() => {
    return () => {
      if (farewellTimerRef.current != null) {
        window.clearTimeout(farewellTimerRef.current);
      }
    };
  }, []);

  function handleMinimizePeek(event?: { stopPropagation?: () => void }) {
    event?.stopPropagation?.();
    const line = FAREWELL_LINES[Math.floor(Math.random() * FAREWELL_LINES.length)]!;
    setOpen(false);
    setMinimizedAway(true);
    localStorage.setItem(MINIMIZED_KEY, "1");
    setFarewell(line);
    if (farewellTimerRef.current != null) {
      window.clearTimeout(farewellTimerRef.current);
    }
    farewellTimerRef.current = window.setTimeout(() => {
      setFarewell(null);
      farewellTimerRef.current = null;
    }, 3800);
  }

  function restorePeekFromChip() {
    if (farewellTimerRef.current != null) {
      window.clearTimeout(farewellTimerRef.current);
      farewellTimerRef.current = null;
    }
    localStorage.removeItem(MINIMIZED_KEY);
    setMinimizedAway(false);
    setFarewell(null);
  }

  function handleCloseChat() {
    setOpen(false);
  }

  async function ensureSession(options?: { forceNew?: boolean }) {
    if (!options?.forceNew && sessionId) return sessionId;

    if (!options?.forceNew) {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        try {
          const response = await fetch(`${caduApiBase()}/api/cadu/session/${saved}/messages`);
          if (response.ok) {
            const data = (await response.json()) as { sessionId: string; messages: CaduMessage[] };
            if (data.sessionId) {
              setSessionId(data.sessionId);
              setMessages(mergeLocalPatchNotes(data.messages ?? []));
              return data.sessionId;
            }
          }
          localStorage.removeItem(STORAGE_KEY);
        } catch {
          localStorage.removeItem(STORAGE_KEY);
        }
      }
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }

    if (!hasCookieConsent()) {
      throw new Error("Aceite os cookies na barra inferior para falar com o Cadu.");
    }

    const created = await postJson<{ sessionId: string; messages: CaduMessage[] }>("/api/cadu/session", {
      source: "easycare-web",
      page,
      consent: true,
      consentVersion: COOKIE_CONSENT_VERSION,
    });
    localStorage.setItem(STORAGE_KEY, created.sessionId);
    setSessionId(created.sessionId);
    setMessages(mergeLocalPatchNotes(created.messages ?? []));
    return created.sessionId;
  }

  async function resetAndOpen() {
    setError(null);
    setBusy(true);
    setMessages([]);
    setSessionId(null);
    writeLocalPatchNotes([]);
    try {
      await ensureSession({ forceNew: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível abrir o Cadu.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOpen() {
    if (farewellTimerRef.current != null) {
      window.clearTimeout(farewellTimerRef.current);
      farewellTimerRef.current = null;
    }
    setFarewell(null);
    setMinimizedAway(false);
    localStorage.removeItem(MINIMIZED_KEY);
    setOpen(true);
    setError(null);
    if (!hasCookieConsent()) {
      setError("Aceite os cookies na barra inferior para falar com o Cadu e salvar o histórico com segurança.");
      return;
    }
    if (sessionId && messages.length > 0) return;
    setBusy(true);
    try {
      await ensureSession();
    } catch {
      try {
        await ensureSession({ forceNew: true });
        setError(null);
      } catch (retryErr) {
        setError(retryErr instanceof Error ? retryErr.message : "Não foi possível abrir o Cadu.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function sendMessage(raw: string) {
    const content = raw.trim();
    if (!content || busy) return;
    setBusy(true);
    setError(null);
    setText("");
    try {
      if (isPatchNoteQuestion(content)) {
        const now = new Date().toISOString();
        const loggedIn = Boolean(document.querySelector(".easycare-authenticated"));
        const userMessage: CaduMessage = { id: Date.now(), role: "user", content, createdAt: now };
        const caduMessage: CaduMessage = {
          id: Date.now() + 1,
          role: "cadu",
          content: caduPatchNoteReply(loggedIn),
          createdAt: now,
        };
        writeLocalPatchNotes([...readLocalPatchNotes(), userMessage, caduMessage]);
        setMessages((current) => [...current, userMessage, caduMessage]);
        return;
      }
      const id = await ensureSession();
      const optimistic: CaduMessage = {
        id: Date.now(),
        role: "user",
        content,
        createdAt: new Date().toISOString(),
      };
      setMessages((current) => [...current, optimistic]);

      const data = await postJson<{ messages: CaduMessage[] }>(`/api/cadu/session/${id}/messages`, {
        content,
        page,
      });
      setMessages((current) => {
        const withoutOptimistic = current.filter((item) => item.id !== optimistic.id);
        return mergeLocalPatchNotes([...withoutOptimistic, ...(data.messages ?? [])]);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao enviar.");
    } finally {
      setBusy(false);
    }
  }

  if (hidden) return null;

  return (
    <div className="pointer-events-none fixed inset-y-0 right-0 z-[60] flex items-end justify-end">
      {/* Painel lateral — sobe do canto inferior direito */}
      <div
        className={cn(
          "pointer-events-auto mb-3 mr-0 flex h-[min(640px,86vh)] w-[min(360px,calc(100vw-1.25rem))] flex-col overflow-hidden rounded-l-3xl border border-r-0 border-[#D8E7F5] bg-white shadow-[-12px_0_40px_rgba(10,15,44,0.16)] transition-transform duration-300 ease-out sm:mb-4",
          open ? "translate-x-0" : "pointer-events-none translate-x-full",
        )}
        aria-hidden={!open}
      >
        <div className="relative shrink-0 overflow-hidden bg-gradient-to-br from-[#0A0F2C] via-[#123A7A] to-[#1F6FEB] px-4 py-3 text-white">
          <div className="pointer-events-none absolute -right-6 -top-8 h-28 w-28 rounded-full bg-[#22D3EE]/20" />
          <div className="relative flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <img
                src={caduAvatarSrc()}
                alt="Cadu"
                className="h-11 w-11 rounded-full border-2 border-white/30 object-cover shadow-lg"
              />
              <div>
                <p className="text-sm font-semibold leading-tight">Cadu</p>
                <p className="text-[11px] text-white/75">
                  {isChristmasSeason() ? "Feliz Natal! Suporte EasyCare" : "Suporte EasyCare"}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleCloseChat}
              className="rounded-full p-1.5 text-white/80 transition hover:bg-white/10 hover:text-white"
              aria-label="Fechar chat"
              title="Fechar chat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#F6F9FC] px-3 py-3">
          {messages.map((message, index) => {
            const mine = message.role === "user";
            const previous = index > 0 ? messages[index - 1] : null;
            const currentDay = dayKey(message.createdAt);
            const showDaySeparator =
              Boolean(currentDay) && (!previous || dayKey(previous.createdAt) !== currentDay);
            const dayLabel = showDaySeparator ? formatConversationDayLabel(message.createdAt) : "";
            const messageTime = formatMessageTime(message.createdAt);

            return (
              <div key={message.id} className="space-y-3">
                {showDaySeparator && dayLabel ? (
                  <div className="flex justify-center py-1">
                    <span className="rounded-lg bg-[#E8EEF5] px-3 py-1 text-[11px] font-medium text-slate-600 shadow-sm">
                      {dayLabel}
                    </span>
                  </div>
                ) : null}
                <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div
                    className={cn(
                      "max-w-[85%] rounded-2xl px-3 pt-2 pb-1.5 text-[13px] leading-relaxed shadow-sm",
                      mine
                        ? "rounded-br-md bg-[#1F6FEB] text-white"
                        : "rounded-bl-md border border-[#E2E8F0] bg-white text-[#0F172A]",
                    )}
                  >
                    <div className="break-words">{renderContent(message.content)}</div>
                    {messageTime ? (
                      <div
                        className={cn(
                          "mt-1 flex justify-end text-[10px] leading-none tabular-nums",
                          mine ? "text-white/70" : "text-slate-400",
                        )}
                      >
                        <time dateTime={message.createdAt}>{messageTime}</time>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
          {busy ? (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Cadu está digitando…
            </div>
          ) : null}
          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <p>{error}</p>
              <button
                type="button"
                className="mt-1.5 font-semibold underline underline-offset-2"
                onClick={() => void resetAndOpen()}
              >
                Tentar de novo
              </button>
            </div>
          ) : null}
          <div ref={bottomRef} />
        </div>

        {messages.length <= 2 ? (
          <div className="flex flex-wrap gap-1.5 border-t border-[#E8EEF5] bg-white px-3 py-2">
            {QUICK_PROMPTS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                disabled={busy}
                onClick={() => void sendMessage(prompt)}
                className="rounded-full border border-[#D8E7F5] bg-[#F8FBFF] px-2.5 py-1 text-[11px] font-medium text-[#0B5CAB] transition hover:border-[#1F6FEB]/40 hover:bg-[#EFF6FF]"
              >
                {prompt}
              </button>
            ))}
          </div>
        ) : null}

        <form
          className="flex items-end gap-2 border-t border-[#E8EEF5] bg-white p-3"
          onSubmit={(event) => {
            event.preventDefault();
            void sendMessage(text);
          }}
        >
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={1}
            placeholder="Pergunte ao Cadu…"
            className="max-h-24 min-h-[40px] flex-1 resize-none rounded-xl border border-[#D8E7F5] bg-[#F8FBFF] px-3 py-2 text-sm outline-none ring-[#1F6FEB]/30 placeholder:text-slate-400 focus:ring-2"
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage(text);
              }
            }}
          />
          <button
            type="submit"
            disabled={busy || !text.trim()}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1F6FEB] text-white shadow-sm transition hover:bg-[#0B5CAB] disabled:opacity-50"
            aria-label="Enviar"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        <div className="border-t border-[#E8EEF5] bg-[#F8FBFF] px-3 py-2 text-center">
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-medium text-[#0B5CAB] hover:underline"
          >
            Preferir humano? WhatsApp {supportWhatsappDisplay}
          </a>
          <p className="mt-1 text-[10px] leading-4 text-slate-400">
            Conversas podem ser salvas com IP para suporte e segurança.
          </p>
        </div>
      </div>

      {/* Minimizado: só o chip — não abre o chat */}
      {!open && minimizedAway ? (
        <div className="pointer-events-none absolute bottom-5 right-3 flex flex-col items-end gap-2 sm:bottom-6 sm:right-4">
          {farewell ? (
            <div
              role="status"
              className="cadu-farewell pointer-events-none max-w-[220px] rounded-2xl rounded-br-md border border-[#D8E7F5] bg-white px-3 py-2 text-[12px] leading-snug text-[#0F172A] shadow-lg"
            >
              {farewell}
            </div>
          ) : null}
          <button
            type="button"
            onClick={restorePeekFromChip}
            className="pointer-events-auto inline-flex items-center gap-2 rounded-full border border-[#D8E7F5] bg-white/95 px-3 py-2 text-xs font-semibold text-[#0B5CAB] shadow-lg backdrop-blur transition hover:bg-[#F8FBFF]"
            aria-label="Mostrar Cadu"
            title="Mostrar Cadu"
          >
            <img
              src={caduAvatarSrc()}
              alt=""
              className="h-6 w-6 rounded-full object-cover"
              draggable={false}
            />
            Cadu
          </button>
          <style>{`
            .cadu-farewell {
              animation: cadu-farewell-in 0.35s ease-out both;
            }
            @keyframes cadu-farewell-in {
              from { opacity: 0; transform: translateY(8px) scale(0.96); }
              to { opacity: 1; transform: translateY(0) scale(1); }
            }
          `}</style>
        </div>
      ) : null}

      {/* Não minimizado: mostra o Cadu peep */}
      {!open && !minimizedAway ? (
        <div className="pointer-events-none absolute bottom-5 right-0 flex flex-col items-end gap-2 sm:bottom-auto sm:top-[58%] sm:-translate-y-1/2">
          <div className="relative">
            <button
              type="button"
              onClick={(event) => handleMinimizePeek(event)}
              className="pointer-events-auto absolute left-0 top-0 z-[2] inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#D8E7F5] bg-white text-[#0B5CAB] shadow-md transition hover:bg-[#F8FBFF]"
              aria-label="Minimizar Cadu"
              title="Minimizar"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
            <button
              type="button"
              onClick={() => void handleOpen()}
              className="cadu-peek-launcher pointer-events-auto origin-bottom-right"
              aria-label="Abrir suporte Cadu"
              title={isChristmasSeason() ? "Feliz Natal! Sou o Cadu" : "Oi! Sou o Cadu"}
            >
              <span className="cadu-peek-bob relative block">
                <span className="cadu-peek-glow" aria-hidden />
                <img
                  src={caduPeekSrc()}
                  alt="Cadu"
                  className="cadu-peek-img relative z-[1] h-[96px] w-auto max-w-[84px] object-contain object-top sm:h-[112px] sm:max-w-[96px]"
                  draggable={false}
                />
              </span>
            </button>
          </div>
          <style>{`
            .cadu-peek-launcher {
              transform: translateX(4%) rotate(-14deg);
              transition: transform 0.28s ease;
            }
            .cadu-peek-launcher:hover {
              transform: translateX(-2%) rotate(-4deg) scale(1.06);
            }
            .cadu-peek-glow {
              position: absolute;
              left: 48%;
              top: 38%;
              z-index: 0;
              width: 90%;
              height: 70%;
              transform: translate(-50%, -50%);
              border-radius: 999px;
              background: radial-gradient(circle, rgba(31,111,235,0.55) 0%, rgba(14,165,233,0.22) 38%, transparent 68%);
              filter: blur(8px);
              pointer-events: none;
            }
            .cadu-peek-img {
              opacity: 1;
              filter: drop-shadow(0 10px 16px rgba(10, 30, 70, 0.22));
              -webkit-mask-image: linear-gradient(to bottom, #000 78%, transparent 100%);
              mask-image: linear-gradient(to bottom, #000 78%, transparent 100%);
            }
            @keyframes cadu-peek-bob {
              0%, 100% { transform: translateY(0) rotate(0deg); }
              35% { transform: translateY(-7px) rotate(2deg); }
              70% { transform: translateY(-2px) rotate(-1.5deg); }
            }
            @keyframes cadu-peek-pulse {
              0%, 100% { opacity: 0.45; transform: translate(-50%, -50%) scale(0.88); }
              50% { opacity: 1; transform: translate(-50%, -50%) scale(1.18); }
            }
            @media (prefers-reduced-motion: no-preference) {
              .cadu-peek-launcher .cadu-peek-bob {
                animation: cadu-peek-bob 2.4s ease-in-out infinite;
              }
              .cadu-peek-launcher .cadu-peek-glow {
                animation: cadu-peek-pulse 1.8s ease-in-out infinite;
              }
              .cadu-peek-launcher:hover .cadu-peek-bob {
                animation: none;
              }
              .cadu-peek-launcher:hover .cadu-peek-glow {
                opacity: 1;
                animation: none;
                transform: translate(-50%, -50%) scale(1.1);
              }
            }
          `}</style>
        </div>
      ) : null}
    </div>
  );
}
