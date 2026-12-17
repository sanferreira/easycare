import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { z } from "zod";
import {
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  MessageCircle,
  Rocket,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { queryClient } from "@/lib/queryClient";
import { buildSupportWhatsappUrl, supportWhatsappDisplay } from "@/lib/contact";
import { maskCnpj } from "@/lib/masks";

const signupSchema = z.object({
  organizationName: z.string().trim().min(2, "Informe o nome da instituição."),
  cnpj: z.string().trim().refine((value) => value.replace(/\D/g, "").length === 14, {
    message: "Informe um CNPJ válido.",
  }),
  phone: z.string().trim().min(8, "Informe um telefone."),
  email: z.string().trim().email("Informe um e-mail válido."),
  adminName: z.string().trim().min(2, "Informe seu nome."),
  username: z.string()
    .trim()
    .min(3, "Informe um usuário com pelo menos 3 caracteres.")
    .regex(/^[a-zA-Z0-9._-]+$/, "Use apenas letras, números, ponto, hífen ou underline."),
  password: z.string().min(8, "A senha deve ter pelo menos 8 caracteres."),
  confirmPassword: z.string().min(8, "Confirme a senha."),
  paymentMethod: z.literal("stripe").default("stripe"),
}).refine((value) => value.password === value.confirmPassword, {
  message: "As senhas não conferem.",
  path: ["confirmPassword"],
});

type SignupValues = z.infer<typeof signupSchema>;

type SignupResponse = {
  redirectPath?: string;
  trialDays: number;
  paymentMethod: "stripe";
  promo?: {
    key: string;
    firstMonthPriceCents: number;
    firstMonthPriceLabel: string;
    regularPriceCents: number | null;
    regularPriceLabel: string | null;
    remaining: number;
    limit: number;
  } | null;
  user?: unknown;
};

type PublicPromoStatus = {
  active: boolean;
  campaignActive: boolean;
  remaining: number;
  limit: number;
  firstMonthPriceCents: number;
  firstMonthPriceLabel: string;
  regularPriceCents: number | null;
  regularPriceLabel: string | null;
};

const inputClassName =
  "h-11 rounded-md border-[#C7D6E6] bg-white px-3.5 text-[15px] text-[#05203C] placeholder:text-[#93A3B7] focus-visible:border-[#0B5CAB] focus-visible:ring-4 focus-visible:ring-[#0B5CAB]/12 focus-visible:ring-offset-0";

const REFERRAL_STORAGE_KEY = "easycare.referralCode";

function normalizeReferralCode(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .slice(0, 40);
}

function readStoredReferralCode(): string {
  try {
    return normalizeReferralCode(window.localStorage.getItem(REFERRAL_STORAGE_KEY));
  } catch {
    return "";
  }
}

function persistReferralCode(code: string) {
  try {
    if (code) window.localStorage.setItem(REFERRAL_STORAGE_KEY, code);
    else window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // ignore storage failures
  }
}

async function parseSignupResponse(res: Response): Promise<SignupResponse> {
  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(payload?.message || "Não foi possível iniciar seu teste.");
  }
  return payload as SignupResponse;
}

export default function Signup() {
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const [referralCode, setReferralCode] = useState("");
  const promoQuery = useQuery<PublicPromoStatus>({
    queryKey: ["/api/public/promo-status"],
    queryFn: async () => {
      const res = await fetch("/api/public/promo-status", { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar promoção.");
      return res.json();
    },
    staleTime: 30_000,
  });
  const promoActive = Boolean(promoQuery.data?.active);
  const promoLabel = promoQuery.data?.firstMonthPriceLabel || "R$ 1,00";
  const regularPriceLabel = promoQuery.data?.regularPriceLabel;
  const promoHeadline = regularPriceLabel
    ? `Ano novo, cuidado organizado: traga sua operação pro EasyCare por apenas ${promoLabel} no primeiro mês · depois ${regularPriceLabel}/mês`
    : `Ano novo, cuidado organizado: traga sua operação pro EasyCare por apenas ${promoLabel} no primeiro mês`;
  const supportUrl = useMemo(
    () => buildSupportWhatsappUrl(
      promoActive
        ? `Olá! Quero começar no EasyCare com a oferta de ${promoLabel} no primeiro mês.`
        : "Olá! Quero ajuda para começar meu teste grátis do EasyCare.",
    ),
    [promoActive, promoLabel],
  );

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const fromQuery = normalizeReferralCode(params.get("ref") || params.get("referral"));
    if (fromQuery) {
      persistReferralCode(fromQuery);
      setReferralCode(fromQuery);
      return;
    }
    setReferralCode(readStoredReferralCode());
  }, []);

  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: {
      organizationName: "",
      cnpj: "",
      phone: "",
      email: "",
      adminName: "",
      username: "",
      password: "",
      confirmPassword: "",
      paymentMethod: "stripe",
    },
  });

  const signupMutation = useMutation({
    mutationFn: async (values: SignupValues & { referralCode?: string }) => {
      const { confirmPassword: _confirmPassword, ...payload } = values;
      const res = await fetch("/api/public/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(payload),
      });
      return parseSignupResponse(res);
    },
    onSuccess: (data) => {
      persistReferralCode("");
      queryClient.clear();
      if (data.user) {
        queryClient.setQueryData(["auth-user"], data.user);
      }
      if (data.promo) {
        toast({
          title: "Conta criada — ative com R$1",
          description: `1º mês por ${data.promo.firstMonthPriceLabel}${data.promo.regularPriceLabel ? ` · depois ${data.promo.regularPriceLabel}/mês` : ""}. Só cartão.`,
        });
      } else {
        toast({
          title: "Teste grátis liberado",
          description: `Seus ${data.trialDays} dias já começaram. Bem-vindo ao EasyCare.`,
        });
      }
      setLocation(data.redirectPath || (data.promo ? "/billing" : "/onboarding"));
    },
    onError: (error: Error) => {
      toast({
        title: "Cadastro não concluído",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  function onSubmit(values: SignupValues) {
    signupMutation.mutate({
      ...values,
      username: values.username.trim().toLowerCase(),
      referralCode: referralCode || undefined,
    });
  }

  return (
    <div
      className="relative flex min-h-screen w-full max-w-[100vw] flex-col overflow-x-hidden text-white"
      style={{
        background:
          "linear-gradient(135deg, #050B1F 0%, #081337 48%, #0D1A40 100%)",
      }}
    >
      <div
        className="pointer-events-none absolute inset-0 z-0 opacity-[0.07]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(34,211,238,0.75) 1px, transparent 1px), linear-gradient(90deg, rgba(34,211,238,0.75) 1px, transparent 1px)",
          backgroundSize: "40px 40px",
        }}
      />
      <div className="pointer-events-none absolute inset-0 z-0 bg-[linear-gradient(90deg,rgba(34,211,238,0.08)_0%,rgba(31,111,235,0.04)_42%,rgba(255,255,255,0)_100%)]" />

      {promoActive ? (
        <div className="relative z-20 promo-marquee" aria-label="Promoção de ano novo EasyCare">
          <div className="promo-marquee-track">
            {[0, 1].map((loop) => (
              <div key={loop} className="promo-marquee-group" aria-hidden={loop === 1}>
                {[
                  promoHeadline,
                  `Restam ${promoQuery.data?.remaining ?? 0} de ${promoQuery.data?.limit ?? 50} vagas`,
                  "Cancele quando quiser · sem fidelidade",
                  "Pagamento só no cartão no 1º mês",
                ].map((text) => (
                  <span key={`${loop}-${text}`} className="promo-marquee-item">
                    <span className="promo-marquee-dot" />
                    {text}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <header className="sticky top-0 z-10 border-b border-white/10 bg-[#050B1F]/85 backdrop-blur-md">
        <div className="mx-auto flex h-20 w-full max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" className="inline-flex items-center" aria-label="EasyCare">
            <img src="/brand/logo-easycare-header.png" alt="EasyCare" className="h-10 w-auto object-contain" />
          </Link>
          <div className="flex items-center gap-3">
            <a
              href={supportUrl}
              target="_blank"
              rel="noreferrer"
              className="hidden h-10 items-center gap-2 rounded-md px-2 text-sm font-bold text-[#76DFFF] transition hover:text-white sm:inline-flex"
            >
              <MessageCircle className="h-4 w-4" />
              Suporte
            </a>
            <Button asChild variant="outline" className="h-10 rounded-md border-white/20 bg-white/5 text-white hover:bg-white/10">
              <Link href="/login">Entrar</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="relative z-10 flex flex-1 items-center overflow-hidden px-5 py-10 sm:px-8 lg:py-14">
        <div className="mx-auto grid w-full min-w-0 max-w-7xl gap-10 lg:grid-cols-[0.92fr_1.08fr] lg:items-center">
          <section className="min-w-0 max-w-xl">
            <div className="inline-flex items-center gap-2 rounded-md border border-[#22D3EE]/25 bg-white/5 px-3 py-2 text-sm font-extrabold text-[#76DFFF]">
              <ShieldCheck className="h-4 w-4" />
              {promoActive
                ? `Ano novo · 1º mês ${promoLabel} · ${promoQuery.data?.remaining ?? 0}/${promoQuery.data?.limit ?? 50} vagas`
                : "7 dias grátis"}
            </div>
            <h1 className="mt-6 max-w-full break-words text-3xl font-extrabold leading-tight tracking-normal text-white sm:text-5xl">
              Cadastre sua instituição e comece hoje.
            </h1>
            <p className="mt-5 max-w-full break-words text-base leading-8 text-white/68 sm:text-lg">
              {promoActive
                ? `${promoHeadline}. Pagamento só no cartão. Cancele quando quiser.`
                : "Informe os dados, escolha se prefere pagar com cartão ou boleto depois do teste e entre no sistema na hora. Sem cobrança nos primeiros 7 dias."}
            </p>
            <div className="mt-8 grid gap-3 text-sm font-semibold text-white/72">
              {(promoActive
                ? [
                    `Sem trial — ative com ${promoLabel} no cartão para liberar o acesso.`,
                    regularPriceLabel
                      ? `A partir do 2º mês: ${regularPriceLabel}/mês.`
                      : "A partir do 2º mês cobra o valor cheio do plano.",
                    "Cancele quando quiser · sem fidelidade.",
                  ]
                : [
                    "Acesso liberado imediatamente após o cadastro.",
                    "Cartão ou boleto — você escolhe como pagar depois.",
                    "Suporte pelo WhatsApp durante a implantação.",
                  ]
              ).map((item) => (
                <span key={item} className="inline-flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#22D3EE]" />
                  {item}
                </span>
              ))}
            </div>
            <a
              href={supportUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-8 inline-flex items-center gap-2 text-sm font-bold text-[#76DFFF] transition hover:text-white"
            >
              <MessageCircle className="h-4 w-4" />
              Falar com suporte: {supportWhatsappDisplay}
            </a>
          </section>

          <section className="w-full min-w-0">
            <div className="w-full min-w-0 overflow-hidden rounded-lg border border-[#D5E4F2] bg-white text-[#05203C] shadow-[0_30px_90px_rgba(0,0,0,0.34)]">
              <div className="h-1 bg-[linear-gradient(90deg,#0B5CAB_0%,#11C5D9_52%,#5F5CFF_100%)]" />
              <div className="p-6 sm:p-8">
                <div className="mb-6">
                  <h2 className="text-2xl font-extrabold tracking-normal text-[#25314B]">
                    {promoActive ? `Começar por ${promoLabel}` : "Começar teste grátis"}
                  </h2>
                  <p className="mt-2 max-w-full break-words text-sm leading-6 text-[#65758B]">
                    {promoActive
                      ? `Preencha os dados. Em seguida ative no cartão por ${promoLabel} para liberar o acesso (restam ${promoQuery.data?.remaining ?? 0} vagas). Sem trial neste período.`
                      : "Preencha os dados e escolha a forma de pagamento para depois do trial."}
                  </p>
                  {promoActive ? (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-800">
                      <CreditCard className="h-3.5 w-3.5" />
                      Cancele quando quiser · sem fidelidade
                    </div>
                  ) : null}
                  {referralCode ? (
                    <div className="mt-3 inline-flex items-center gap-2 rounded-md border border-[#0B5CAB]/20 bg-[#0B5CAB]/8 px-3 py-1.5 text-xs font-semibold text-[#0B5CAB]">
                      <Sparkles className="h-3.5 w-3.5" />
                      Indicação: {referralCode}
                    </div>
                  ) : null}
                </div>

                <Form {...form}>
                  <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-5">
                    <div className="grid gap-4 sm:grid-cols-2">
                      <FormField
                        control={form.control}
                        name="organizationName"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-sm font-bold text-[#354258]">Instituição</FormLabel>
                            <FormControl>
                              <Input {...field} className={inputClassName} placeholder="Nome da instituição" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="cnpj"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-bold text-[#354258]">CNPJ</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                value={field.value ?? ""}
                                onChange={(event) => field.onChange(maskCnpj(event.target.value))}
                                maxLength={18}
                                className={inputClassName}
                                placeholder="00.000.000/0000-00"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="phone"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-bold text-[#354258]">WhatsApp</FormLabel>
                            <FormControl>
                              <Input {...field} className={inputClassName} placeholder="(19) 99999-9999" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-sm font-bold text-[#354258]">E-mail</FormLabel>
                            <FormControl>
                              <Input {...field} type="email" className={inputClassName} placeholder="contato@instituicao.com.br" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="adminName"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-sm font-bold text-[#354258]">Seu nome</FormLabel>
                            <FormControl>
                              <Input {...field} className={inputClassName} placeholder="Responsável pela conta" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="username"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-bold text-[#354258]">Usuário</FormLabel>
                            <FormControl>
                              <Input {...field} className={inputClassName} placeholder="admin" autoComplete="username" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="password"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel className="text-sm font-bold text-[#354258]">Senha</FormLabel>
                            <FormControl>
                              <Input {...field} type="password" className={inputClassName} placeholder="Mínimo 8 caracteres" autoComplete="new-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="confirmPassword"
                        render={({ field }) => (
                          <FormItem className="sm:col-span-2">
                            <FormLabel className="text-sm font-bold text-[#354258]">Confirmar senha</FormLabel>
                            <FormControl>
                              <Input {...field} type="password" className={inputClassName} placeholder="Digite a senha novamente" autoComplete="new-password" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <div className="sm:col-span-2 rounded-md border border-[#BFD7F2] bg-[#F8FBFF] px-4 py-3">
                        <p className="inline-flex items-center gap-2 text-sm font-extrabold text-[#05203C]">
                          <CreditCard className="h-4 w-4 text-[#0B5CAB]" />
                          Pagamento pela Stripe
                        </p>
                        <p className="mt-1 text-xs leading-5 text-[#65758B]">
                          {promoActive
                            ? `Após o cadastro você ativa no cartão por ${promoLabel}. A partir do 2º mês${regularPriceLabel ? ` cobra ${regularPriceLabel}` : " cobra o valor cheio"}. Sem boleto nesta oferta.`
                            : "Depois do teste, a cobrança é online na Stripe. Dá pra pagar com cartão ou boleto no próprio checkout."}
                        </p>
                      </div>
                      <input type="hidden" {...form.register("paymentMethod")} value="stripe" />
                    </div>

                    <Button
                      type="submit"
                      disabled={signupMutation.isPending}
                      className="h-12 w-full rounded-md border border-[#0A559F] bg-[#0B5CAB] font-bold text-white shadow-[0_12px_24px_rgba(11,92,171,0.18)] transition hover:bg-[#084B8A]"
                    >
                      {signupMutation.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          {promoActive ? "Criando sua conta..." : "Liberando seu teste..."}
                        </>
                      ) : (
                        <>
                          <Rocket className="h-4 w-4" />
                          {promoActive
                            ? `Começar por ${promoLabel}`
                            : "Começar 7 dias grátis"}
                          <ArrowRight className="h-4 w-4" />
                        </>
                      )}
                    </Button>
                  </form>
                </Form>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer className="relative z-10 border-t border-white/10 bg-[#050B1F]/38">
        <div className="mx-auto flex min-h-14 w-full max-w-7xl flex-col items-center justify-between gap-2 px-5 py-3 text-xs text-white/45 sm:flex-row sm:px-8">
          <span>© 2026 EasyCare</span>
          <div className="flex items-center gap-4">
            <Link href="/" className="transition hover:text-white">Página inicial</Link>
            <Link href="/termos" className="transition hover:text-white">Termos</Link>
            <Link href="/privacidade" className="transition hover:text-white">Privacidade</Link>
            <a href={supportUrl} target="_blank" rel="noreferrer" className="transition hover:text-white">
              WhatsApp
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
