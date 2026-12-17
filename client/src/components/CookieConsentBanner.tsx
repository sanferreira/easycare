import { useEffect, useState } from "react";
import { Link } from "wouter";

export const COOKIE_CONSENT_KEY = "easycare.cookie.consent";
export const COOKIE_CONSENT_VERSION = "cadu-cookies-v1";

type ConsentPayload = {
  version: string;
  acceptedAt: string;
};

function readConsent(): ConsentPayload | null {
  try {
    const raw = localStorage.getItem(COOKIE_CONSENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConsentPayload;
    if (!parsed?.version || !parsed?.acceptedAt) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasCookieConsent(version = COOKIE_CONSENT_VERSION): boolean {
  const consent = readConsent();
  return Boolean(consent && consent.version === version);
}

function writeConsentCookie() {
  const maxAge = 60 * 60 * 24 * 365;
  document.cookie = `easycare_consent=${COOKIE_CONSENT_VERSION}; path=/; max-age=${maxAge}; SameSite=Lax`;
}

export function CookieConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    setVisible(!hasCookieConsent());
  }, []);

  function accept() {
    const payload: ConsentPayload = {
      version: COOKIE_CONSENT_VERSION,
      acceptedAt: new Date().toISOString(),
    };
    localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(payload));
    writeConsentCookie();
    window.dispatchEvent(new CustomEvent("easycare:cookie-consent", { detail: payload }));
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-[70] p-3 sm:p-4">
      <div className="pointer-events-auto mx-auto flex max-w-3xl flex-col gap-3 rounded-2xl border border-[#D8E7F5] bg-white/95 p-4 shadow-[0_18px_40px_rgba(10,15,44,0.18)] backdrop-blur sm:flex-row sm:items-center sm:gap-4">
        <p className="flex-1 text-[13px] leading-5 text-[#53657A]">
          Usamos cookies para o site funcionar melhor e guardamos o histórico do Cadu (incluindo IP
          e navegador) só para suporte e segurança. Ao aceitar, você concorda com isso. Detalhes na{" "}
          <Link href="/privacidade" className="font-semibold text-[#0B5CAB] underline underline-offset-2">
            Política de Privacidade
          </Link>
          .
        </p>
        <button
          type="button"
          onClick={accept}
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-[#1F6FEB] px-4 text-sm font-semibold text-white transition hover:bg-[#0B5CAB]"
        >
          Aceitar
        </button>
      </div>
    </div>
  );
}
