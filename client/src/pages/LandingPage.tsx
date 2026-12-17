import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent } from "react";
import { Link } from "wouter";
import { useQuery } from "@tanstack/react-query";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  ArrowRight,
  BarChart3,
  BedDouble,
  Building2,
  Calculator,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ClipboardCheck,
  Clock3,
  CreditCard,
  ExternalLink,
  FileText,
  Gift,
  HeartHandshake,
  Home,
  LockKeyhole,
  MessageCircle,
  Newspaper,
  Pill,
  ShieldCheck,
  Stethoscope,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildSupportWhatsappUrl, supportWhatsappDisplay } from "@/lib/contact";

type PublicPromoStatus = {
  active: boolean;
  remaining: number;
  limit: number;
  firstMonthPriceLabel: string;
  regularPriceLabel: string | null;
};

type PublicPlan = {
  id: "monthly" | "semiannual" | "annual";
  name: string;
  configured: boolean;
  patientLimit: number;
  amount: number | null;
  currency: string;
  interval: string;
  intervalCount: number;
  formattedAmount: string | null;
};

type PublicPlansResponse = {
  plans: PublicPlan[];
  savingsByPlan: {
    semiannual: { percent: number | null; formattedMonthlyEquivalent: string | null } | null;
    annual: { percent: number | null; formattedMonthlyEquivalent: string | null } | null;
  };
};

type CardItem = {
  title: string;
  text: string;
  icon: LucideIcon;
};

type MediaArticle = {
  outlet: string;
  category: string;
  url: string;
  accent: string;
  rotation: string;
  className: string;
  logoSrc?: string;
  logoTone?: "dark" | "light";
  featured?: boolean;
};

const navItems = [
  ["Soluções", "#solucoes"],
  ["Plataforma", "#plataforma"],
  ["Mídia", "#midia"],
  ["Acessos", "#acessos"],
  ["Segmentos", "#segmentos"],
  ["Planos", "#plano"],
  ["Pagamento", "#pagamento"],
  ["FAQ", "#faq"],
];

const proofItems = [
  { label: "Prontuário, medicação e ocorrências", value: "Paciente" },
  { label: "Escalas, ponto eletrônico e permissões", value: "Equipe" },
  { label: "DRE, contratos e calculadora automática", value: "Gestor" },
  { label: "Portal com informações compartilhadas", value: "Família" },
];

const mediaTitle = "Do campo à tecnologia: como o EasyCare nasce da prática e propõe um novo padrão de gestão no mercado de cuidados";

const mediaArticles: MediaArticle[] = [
  {
    outlet: "Folha Negócios",
    category: "Gestão & inovação",
    url: "https://folhanegocios.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados",
    accent: "#0B5CAB",
    rotation: "-1.5deg",
    logoSrc: "/media-logos/folha-negocios.svg",
    featured: true,
    className: "md:col-span-2 lg:absolute lg:left-[45%] lg:top-[82px] lg:z-30 lg:w-[430px] xl:w-[510px]",
  },
  {
    outlet: "IstoÉ Negócios",
    category: "Inovação",
    url: "https://istoenegocios.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#C1121F",
    rotation: "-4deg",
    logoSrc: "/media-logos/istoe-negocios.png",
    className: "lg:absolute lg:left-[3%] lg:top-[52px] lg:z-10 lg:w-[300px] xl:w-[350px]",
  },
  {
    outlet: "Correio do Ceará",
    category: "Tecnologia",
    url: "https://correiodoceara.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "1.5deg",
    logoSrc: "/media-logos/correio-ceara.webp",
    logoTone: "light",
    className: "lg:absolute lg:left-[25%] lg:top-[68px] lg:z-20 lg:w-[300px] xl:w-[350px]",
  },
  {
    outlet: "US.News",
    category: "Tecnologia",
    url: "https://usnews.com.br/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#123F74",
    rotation: "-4deg",
    logoSrc: "/media-logos/us-news.png",
    className: "lg:absolute lg:right-[3%] lg:top-[42px] lg:z-10 lg:w-[300px] xl:w-[350px]",
  },
  {
    outlet: "Jornal do Recife",
    category: "Negócios",
    url: "https://jornaldorecife.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "-1deg",
    logoSrc: "/media-logos/jornal-recife.webp",
    className: "lg:absolute lg:left-[0%] lg:top-[250px] lg:z-20 lg:w-[310px] xl:w-[360px]",
  },
  {
    outlet: "Success",
    category: "Negócios",
    url: "https://successmagazine.com.br/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#111827",
    rotation: "0.5deg",
    logoSrc: "/media-logos/success.webp",
    className: "lg:absolute lg:left-[25%] lg:top-[258px] lg:z-10 lg:w-[300px] xl:w-[350px]",
  },
  {
    outlet: "Businessweek",
    category: "Inovação",
    url: "https://businessweek.com.br/2026/05/06/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "4deg",
    logoSrc: "/media-logos/businessweek.svg",
    className: "lg:absolute lg:right-[0%] lg:top-[266px] lg:z-20 lg:w-[295px] xl:w-[345px]",
  },
  {
    outlet: "IstoÉ Tech",
    category: "Tecnologia",
    url: "https://istoe.tech/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0E7490",
    rotation: "1.5deg",
    logoSrc: "/media-logos/istoe-tech.png",
    logoTone: "light",
    className: "lg:absolute lg:left-[2%] lg:top-[438px] lg:z-10 lg:w-[310px] xl:w-[360px]",
  },
  {
    outlet: "PeopleBrasil",
    category: "Tecnologia",
    url: "https://peoplebrasil.com.br/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0891B2",
    rotation: "-1deg",
    logoSrc: "/media-logos/people-brasil.png",
    className: "lg:absolute lg:left-[26%] lg:top-[444px] lg:z-10 lg:w-[305px] xl:w-[355px]",
  },
  {
    outlet: "Jurídico.News",
    category: "Direito & gestão",
    url: "https://juridico.news/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#B91C1C",
    rotation: "0.5deg",
    logoSrc: "/media-logos/juridico-news.webp",
    className: "lg:absolute lg:left-[51%] lg:top-[438px] lg:z-10 lg:w-[310px] xl:w-[360px]",
  },
  {
    outlet: "Gazeta de Brasília",
    category: "Negócios",
    url: "https://gazetadebrasilia.com/2026/05/06/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "4deg",
    logoSrc: "/media-logos/gazeta-brasilia.png",
    className: "lg:absolute lg:right-[2%] lg:top-[456px] lg:z-10 lg:w-[305px] xl:w-[355px]",
  },
  {
    outlet: "Correio de Alagoas",
    category: "Tecnologia",
    url: "https://correiodealagoas.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "-2deg",
    logoSrc: "/media-logos/correio-alagoas.webp",
    className: "",
  },
  {
    outlet: "Correio do Pará",
    category: "Tecnologia",
    url: "https://correiodopara.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#075DA8",
    rotation: "2deg",
    logoSrc: "/media-logos/correio-para.webp",
    className: "",
  },
  {
    outlet: "Business of Fashion",
    category: "Negócios",
    url: "https://businessoffashion.com.br/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#334155",
    rotation: "-1deg",
    logoSrc: "/media-logos/business-of-fashion.webp",
    className: "",
  },
  {
    outlet: "Poder e Negócios",
    category: "Gestão",
    url: "https://poderenegocios.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#7C2D12",
    rotation: "1deg",
    logoSrc: "/media-logos/poder-negocios.png",
    className: "",
  },
  {
    outlet: "Justiça.News",
    category: "Direito & gestão",
    url: "https://justica.news/2026/05/06/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#B91C1C",
    rotation: "-1deg",
    logoSrc: "/media-logos/justica-news.png",
    className: "",
  },
  {
    outlet: "IstoÉ Rio",
    category: "Tecnologia",
    url: "https://istoerio.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0E7490",
    rotation: "1deg",
    logoSrc: "/media-logos/istoe-rio.png",
    logoTone: "light",
    className: "",
  },
  {
    outlet: "IstoÉ SC",
    category: "Tecnologia",
    url: "https://istoesc.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0E7490",
    rotation: "-1deg",
    logoSrc: "/media-logos/istoe-sc.webp",
    className: "",
  },
  {
    outlet: "IstoÉ Bahia",
    category: "Tecnologia",
    url: "https://istoebahia.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0E7490",
    rotation: "1deg",
    logoSrc: "/media-logos/istoe-bahia.webp",
    logoTone: "light",
    className: "",
  },
  {
    outlet: "IstoÉ Floripa",
    category: "Tecnologia",
    url: "https://istoefloripa.com/do-campo-a-tecnologia-como-o-easycare-nasce-da-pratica-e-propoe-um-novo-padrao-de-gestao-no-mercado-de-cuidados/",
    accent: "#0E7490",
    rotation: "-1deg",
    logoSrc: "/media-logos/istoe-floripa.webp",
    className: "",
  },
];

const featuredMediaArticles = mediaArticles.slice(0, 11);

const solutionCards: CardItem[] = [
  {
    title: "Prontuário sem bagunça",
    text: "Evoluções, sinais vitais, documentos e ocorrências ficam no histórico do paciente.",
    icon: FileText,
  },
  {
    title: "Medicação no horário",
    text: "Acompanhe prescrições, doses previstas, atrasos e registros de administração.",
    icon: Pill,
  },
  {
    title: "Equipe e escala",
    text: "Monte plantões, acompanhe cuidadores, cargos e acesso de cada perfil.",
    icon: CalendarClock,
  },
  {
    title: "Ponto eletrônico",
    text: "Equipe registra entrada, pausas e saída; o gestor revisa pendências, ajustes e espelho de ponto.",
    icon: Clock3,
  },
  {
    title: "Calculadora automática",
    text: "Contratos, escalas, custos da equipe e contas alimentam previsões de resultado sem planilha solta.",
    icon: Calculator,
  },
  {
    title: "Portal da família",
    text: "Responsáveis acompanham informações compartilhadas pela equipe com acesso próprio e seguro.",
    icon: HeartHandshake,
  },
];

const platformRows: CardItem[] = [
  {
    title: "Dados do paciente",
    text: "Cadastro, familiares, documentos e histórico assistencial.",
    icon: BedDouble,
  },
  {
    title: "Rotina da equipe",
    text: "Escalas, plantões, cargos e ocorrências do dia.",
    icon: Users,
  },
  {
    title: "Ponto e produtividade",
    text: "Batidas, ajustes, aprovações e fechamento mensal do ponto eletrônico.",
    icon: Clock3,
  },
  {
    title: "Gestão do negócio",
    text: "CRM, contratos, mensalidades, DRE e calculadora automática.",
    icon: BarChart3,
  },
];

const accessCards: CardItem[] = [
  {
    title: "Gestor",
    text: "Acompanha indicadores, financeiro, ponto eletrônico, permissões e pendências da operação.",
    icon: UserCog,
  },
  {
    title: "Equipe",
    text: "Registra rotina assistencial, medicações, ocorrências, escalas e marcações de ponto.",
    icon: Users,
  },
  {
    title: "Família",
    text: "Acessa o portal para ver dados compartilhados sobre o paciente, sem entrar na área interna.",
    icon: HeartHandshake,
  },
];

const segmentCards: CardItem[] = [
  {
    title: "ILPIs e casas de repouso",
    text: "Centralize a rotina assistencial, administrativa e financeira da instituição.",
    icon: Building2,
  },
  {
    title: "Home care",
    text: "Acompanhe atendimentos, cuidadores, registros e comunicação com responsáveis.",
    icon: Home,
  },
  {
    title: "Agências de cuidadores",
    text: "Controle equipe, oportunidades comerciais, plantões e prestação de contas.",
    icon: HeartHandshake,
  },
  {
    title: "Operações multiunidade",
    text: "Separe organizações, usuários, permissões e configurações de cada operação.",
    icon: Stethoscope,
  },
];

const planFeatures = [
  "Pacientes, familiares e portal da família",
  "Prontuário, medicações e ocorrências",
  "Equipe, escalas e ponto eletrônico",
  "Financeiro, contratos e calculadora automática",
  "CRM, permissões e superadmin",
  "Auditoria de acessos e alterações importantes",
];

function buildPaymentSteps(promoActive: boolean) {
  if (promoActive) {
    return [
      "Cadastre a instituição no site.",
      "Ative com R$1 no 1º mês para liberar o acesso.",
      "A partir do 2º mês cobra o valor cheio. Cancele quando quiser, sem fidelidade.",
    ];
  }
  return [
    "O cliente cadastra a própria instituição e escolhe cartão ou boleto.",
    "O teste de 7 dias é liberado na hora, sem depender do pagamento.",
    "Depois do trial, a cobrança segue por cartão (Stripe) ou boleto com a equipe EasyCare.",
  ];
}

function buildFaqs(promoActive: boolean, promoLabel: string) {
  return [
    {
      question: "Meus dados e os dados dos pacientes ficam seguros?",
      answer: "Sim. O EasyCare trabalha com acesso por perfil, sessões protegidas e rotina de auditoria para registros importantes. Dados de cartão ficam na Stripe; boleto é tratado com a equipe comercial. O EasyCare guarda o status do acesso e da assinatura.",
    },
    {
      question: "O EasyCare ajuda na LGPD?",
      answer: "Ajuda na organização e rastreabilidade: permissões por função, histórico de alterações e separação entre acesso da equipe, gestor e família. A adequação final depende também dos processos internos da instituição.",
    },
    {
      question: promoActive ? "A promoção de R$1 cobra no começo?" : "O teste grátis cobra algo no começo?",
      answer: promoActive
        ? `Sim. ${promoLabel} no 1º mês libera o acesso. Depois cobra o valor cheio do plano, sem fidelidade.`
        : "Não. Você cadastra a instituição, escolhe se prefere pagar com cartão ou boleto depois, e já entra com 7 dias grátis. A cobrança só acontece após o período de teste.",
    },
    {
      question: "Posso cancelar quando quiser?",
      answer: "Sim. No plano mensal, o cancelamento é livre (sem fidelidade). Nos planos semestral e anual, o acesso segue até o fim do período contratado, porque o pagamento é feito à vista com desconto.",
    },
    {
      question: "Tem suporte para implantação?",
      answer: "Sim. O cadastro é self-service, mas o suporte acompanha a ativação pelo WhatsApp para ajudar em plano, cobrança, equipe, pacientes, ponto eletrônico e portal da família.",
    },
    {
      question: "Todos os planos têm os mesmos recursos?",
      answer: "Sim. A diferença está no período contratado, na economia e no limite de pacientes. Mensal libera até 30 pacientes, semestral até 40 e anual até 60.",
    },
  ];
}

function EasyCareLogo() {
  return (
    <Link href="/" className="inline-flex items-center" aria-label="EasyCare">
      <img src="/brand/logo-easycare-light-header.png" alt="EasyCare" className="h-10 w-auto object-contain" />
    </Link>
  );
}

function TrialCtaPanel({
  promoActive,
  ctaLabel,
}: {
  promoActive: boolean;
  ctaLabel: string;
}) {
  const steps = promoActive
    ? [
        ["1", "Cadastre a instituição no site."],
        ["2", "Ative com R$1 no 1º mês."],
        ["3", "Acesso liberado. Cancele quando quiser."],
      ]
    : [
        ["1", "Cadastre a instituição e escolha cartão ou boleto."],
        ["2", "O teste de 7 dias é liberado na hora."],
        ["3", "Entre no sistema e configure a rotina da operação."],
      ];

  return (
    <div className="rounded-md border border-[#D8E7F5] bg-white p-5 shadow-sm sm:p-6">
      <div className="grid gap-4">
        {steps.map(([step, text]) => (
          <div key={step} className="grid grid-cols-[40px_1fr] gap-3 rounded-md bg-[#F7FBFC] p-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-md bg-[#0B5CAB] text-sm font-extrabold text-white">
              {step}
            </span>
            <p className="text-sm font-semibold leading-6 text-[#30465F]">{text}</p>
          </div>
        ))}
      </div>
      <Button asChild className="mt-5 h-12 w-full rounded-md bg-[#0B5CAB] text-white hover:bg-[#084B8A]">
        <Link href="/signup">
          {ctaLabel}
          <ArrowRight className="h-4 w-4" />
        </Link>
      </Button>
      <p className="mt-3 text-center text-xs leading-5 text-[#5F7085]">
        Suporte no WhatsApp: {supportWhatsappDisplay}
      </p>
    </div>
  );
}

function SectionHeading({
  eyebrow,
  title,
  text,
  centered = false,
}: {
  eyebrow: string;
  title: string;
  text?: string;
  centered?: boolean;
}) {
  return (
    <div className={centered ? "mx-auto max-w-3xl text-center" : "max-w-3xl"}>
      <p className="text-sm font-extrabold uppercase tracking-normal text-[#0B5CAB]">{eyebrow}</p>
      <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-normal text-[#05203C] sm:text-4xl">
        {title}
      </h2>
      {text ? <p className="mt-4 text-base leading-7 text-[#53657A]">{text}</p> : null}
    </div>
  );
}

function SolutionCard({ item }: { item: CardItem }) {
  return (
    <article className="group rounded-md border border-[#D8E7F5] bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-[#0B5CAB]/45 hover:shadow-md">
      <div className="flex h-11 w-11 items-center justify-center rounded-md bg-[#EAF5FF] text-[#0B5CAB]">
        <item.icon className="h-5 w-5" />
      </div>
      <h3 className="mt-5 text-xl font-extrabold leading-7 tracking-normal text-[#05203C]">{item.title}</h3>
      <p className="mt-3 text-sm leading-6 text-[#53657A]">{item.text}</p>
      <Link href="/signup" className="mt-5 inline-flex items-center gap-2 text-sm font-bold text-[#0B5CAB]">
        Ver no sistema
        <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
      </Link>
    </article>
  );
}

const productTourScreens = [
  {
    id: "dashboard",
    label: "Dashboard",
    title: "Rotina do dia sob controle",
    caption: "Pacientes, pendências e plantões na mesma visão.",
  },
  {
    id: "medicacao",
    label: "Medicação",
    title: "Dose certa, no horário certo",
    caption: "Agenda de medicação com status e responsável.",
  },
  {
    id: "ponto",
    label: "Ponto",
    title: "Equipe com batida auditável",
    caption: "Entrada, saída e ajustes sem planilha.",
  },
  {
    id: "financeiro",
    label: "Financeiro",
    title: "Resultado previsto sem Excel",
    caption: "Contratos, mensalidades e margem da operação.",
  },
] as const;

type ProductTourScreenId = (typeof productTourScreens)[number]["id"];

const productTourSteps: Array<{ screen: ProductTourScreenId; x: number; y: number }> = [
  { screen: "dashboard", x: 34, y: 42 },
  { screen: "dashboard", x: 72, y: 58 },
  { screen: "medicacao", x: 48, y: 46 },
  { screen: "medicacao", x: 78, y: 62 },
  { screen: "ponto", x: 40, y: 52 },
  { screen: "financeiro", x: 68, y: 48 },
];

function ProductScreenContent({ screen }: { screen: ProductTourScreenId }) {
  if (screen === "medicacao") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-extrabold text-[#05203C]">Medicações de hoje</p>
          <span className="rounded-md bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700">8/12 ok</span>
        </div>
        {[
          ["08:00", "Losartana 50mg", "D. Helena", "Aplicada"],
          ["10:00", "Insulina NPH", "Sr. Paulo", "Pendente"],
          ["12:00", "Omeprazol 20mg", "D. Clara", "Pendente"],
        ].map(([time, med, patient, status]) => (
          <div key={`${time}-${med}`} className="flex items-center gap-3 rounded-md border border-[#E4EEF7] bg-white px-3 py-2.5">
            <span className="w-12 text-xs font-extrabold text-[#0B5CAB]">{time}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-bold text-[#05203C]">{med}</p>
              <p className="truncate text-xs text-[#65758B]">{patient}</p>
            </div>
            <span className={`rounded-md px-2 py-1 text-[10px] font-bold ${status === "Aplicada" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {status}
            </span>
          </div>
        ))}
      </div>
    );
  }

  if (screen === "ponto") {
    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-sm font-extrabold text-[#05203C]">Ponto eletrônico</p>
          <span className="text-xs font-semibold text-[#65758B]">Turno manhã</span>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {[
            ["12", "Presentes"],
            ["2", "Atrasos"],
            ["1", "Falta"],
          ].map(([value, label]) => (
            <div key={label} className="rounded-md bg-[#F3F9FF] px-3 py-3 text-center">
              <p className="text-xl font-extrabold text-[#05203C]">{value}</p>
              <p className="mt-1 text-[11px] font-semibold text-[#65758B]">{label}</p>
            </div>
          ))}
        </div>
        {[
          ["Ana Ribeiro", "Enfermagem", "07:58"],
          ["Marcos Lima", "Cuidador", "08:12"],
          ["Juliana Costa", "Técnica", "07:51"],
        ].map(([name, role, time]) => (
          <div key={name} className="flex items-center justify-between rounded-md border border-[#E4EEF7] bg-white px-3 py-2.5">
            <div>
              <p className="text-sm font-bold text-[#05203C]">{name}</p>
              <p className="text-xs text-[#65758B]">{role}</p>
            </div>
            <span className="text-sm font-extrabold text-[#0B5CAB]">{time}</span>
          </div>
        ))}
      </div>
    );
  }

  if (screen === "financeiro") {
    return (
      <div className="space-y-3">
        <div className="rounded-md bg-[#05203C] px-4 py-4 text-white">
          <p className="text-xs font-semibold text-white/65">Resultado previsto do mês</p>
          <p className="mt-1 text-3xl font-extrabold tracking-normal">R$ 48.250</p>
          <p className="mt-2 text-xs font-semibold text-emerald-300">+12% vs mês anterior</p>
        </div>
        {[
          ["Mensalidades", "R$ 62.400", "Recebido"],
          ["Folha / plantões", "R$ 18.900", "Previsto"],
          ["Insumos", "R$ 4.250", "Previsto"],
        ].map(([label, value, tag]) => (
          <div key={label} className="flex items-center justify-between rounded-md border border-[#E4EEF7] bg-white px-3 py-2.5">
            <div>
              <p className="text-sm font-bold text-[#05203C]">{label}</p>
              <p className="text-xs text-[#65758B]">{tag}</p>
            </div>
            <span className="text-sm font-extrabold text-[#05203C]">{value}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {[
          ["42", "pacientes"],
          ["7", "pendências"],
          ["12", "plantões"],
        ].map(([value, label]) => (
          <div key={label} className="rounded-md bg-[#F3F9FF] px-3 py-3">
            <p className="text-xl font-extrabold text-[#05203C]">{value}</p>
            <p className="mt-1 text-[11px] font-semibold text-[#65758B]">{label}</p>
          </div>
        ))}
      </div>
      <div className="rounded-md border border-[#E4EEF7] bg-white p-3">
        <p className="text-xs font-bold uppercase tracking-wide text-[#0B5CAB]">Próximas ações</p>
        <div className="mt-3 space-y-2">
          {[
            "Revisar medicação das 10h",
            "Confirmar escala do fim de semana",
            "Fechar mensalidades em atraso",
          ].map((item) => (
            <div key={item} className="flex items-center gap-2 text-sm font-semibold text-[#30465F]">
              <span className="h-1.5 w-1.5 rounded-full bg-[#0B5CAB]" />
              {item}
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-md border border-[#E4EEF7] bg-white p-3">
          <p className="text-xs font-semibold text-[#65758B]">Ocupação</p>
          <p className="mt-1 text-lg font-extrabold text-[#05203C]">86%</p>
        </div>
        <div className="rounded-md border border-[#E4EEF7] bg-white p-3">
          <p className="text-xs font-semibold text-[#65758B]">Famílias ativas</p>
          <p className="mt-1 text-lg font-extrabold text-[#05203C]">29</p>
        </div>
      </div>
    </div>
  );
}

function ProductTourDemo() {
  const frameRef = useRef<HTMLDivElement>(null);
  const [activeId, setActiveId] = useState<ProductTourScreenId>("dashboard");
  const [cursor, setCursor] = useState({ x: 34, y: 42 });
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [hovering, setHovering] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);

  const activeScreen = productTourScreens.find((screen) => screen.id === activeId) ?? productTourScreens[0];

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduceMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (hovering || reduceMotion) return undefined;
    let step = 0;
    const timer = window.setInterval(() => {
      step = (step + 1) % productTourSteps.length;
      const next = productTourSteps[step];
      setActiveId(next.screen);
      setCursor({ x: next.x, y: next.y });
    }, 2200);
    return () => window.clearInterval(timer);
  }, [hovering, reduceMotion]);

  function handleMove(event: ReactMouseEvent<HTMLDivElement>) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
    setCursor({ x: px * 100, y: py * 100 });
    if (!reduceMotion) {
      setTilt({
        x: (py - 0.5) * -7,
        y: (px - 0.5) * 9,
      });
    }
  }

  function handleLeave() {
    setHovering(false);
    setTilt({ x: 0, y: 0 });
  }

  const frameStyle = {
    transform: reduceMotion ? undefined : `perspective(1200px) rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)`,
  } as CSSProperties;

  return (
    <div className="product-tour">
      <div className="mb-5 flex flex-wrap gap-2">
        {productTourScreens.map((screen) => {
          const selected = screen.id === activeId;
          return (
            <button
              key={screen.id}
              type="button"
              onClick={() => {
                setActiveId(screen.id);
                setCursor({ x: 52, y: 48 });
              }}
              className={`rounded-md px-3 py-2 text-sm font-bold transition ${
                selected
                  ? "bg-[#0B5CAB] text-white"
                  : "bg-white text-[#30465F] ring-1 ring-[#D8E7F5] hover:bg-[#EAF5FF] hover:text-[#0B5CAB]"
              }`}
            >
              {screen.label}
            </button>
          );
        })}
      </div>

      <div
        ref={frameRef}
        className={`product-tour-frame${hovering ? " is-hovering" : ""}`}
        style={frameStyle}
        onMouseEnter={() => setHovering(true)}
        onMouseMove={handleMove}
        onMouseLeave={handleLeave}
      >
        <div className="product-tour-chrome">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[#FF5F57]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#FEBC2E]" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#28C840]" />
          </div>
          <div className="product-tour-url">app.easycaregestao.com.br/{activeScreen.id}</div>
        </div>

        <div className="product-tour-body">
          <aside className="product-tour-sidebar">
            <p className="text-[11px] font-extrabold uppercase tracking-wide text-[#86D7FF]">EasyCare</p>
            <div className="mt-4 space-y-1.5">
              {productTourScreens.map((screen) => (
                <button
                  key={screen.id}
                  type="button"
                  onClick={() => setActiveId(screen.id)}
                  className={`block w-full rounded-md px-2.5 py-2 text-left text-xs font-bold transition ${
                    screen.id === activeId ? "bg-white/15 text-white" : "text-white/60 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {screen.label}
                </button>
              ))}
            </div>
          </aside>

          <div className="product-tour-main">
            <div className="mb-4">
              <p className="text-xs font-bold uppercase tracking-wide text-[#0B5CAB]">{activeScreen.label}</p>
              <h3 className="mt-1 text-xl font-extrabold tracking-normal text-[#05203C]">{activeScreen.title}</h3>
              <p className="mt-1 text-sm text-[#65758B]">{activeScreen.caption}</p>
            </div>
            <ProductScreenContent screen={activeId} />
          </div>
        </div>

        <div
          className="product-tour-cursor"
          style={{ left: `${cursor.x}%`, top: `${cursor.y}%` }}
          aria-hidden
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path
              d="M5 3.5L19.5 12.2L12.4 13.7L9.8 20.5L5 3.5Z"
              fill="#05203C"
              stroke="white"
              strokeWidth="1.4"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      </div>

      <p className="mt-4 text-center text-sm font-semibold text-[#53657A]">
        Passe o mouse na tela para explorar. O cursor mostra o fluxo da operação.
      </p>
    </div>
  );
}

function MediaOutletBrand({ article }: { article: MediaArticle }) {
  if (!article.logoSrc) {
    return (
      <p
        className={`font-serif font-extrabold leading-none tracking-normal ${
          article.featured ? "text-3xl sm:text-4xl" : "text-xl sm:text-2xl"
        }`}
        style={{ color: article.accent }}
      >
        {article.outlet}
      </p>
    );
  }

  if (article.logoTone === "light") {
    return (
      <span
        className={`media-card-logo-mask ${article.featured ? "media-card-logo-mask-featured" : ""}`}
        role="img"
        aria-label={article.outlet}
        style={
          {
            "--card-logo-url": `url(${article.logoSrc})`,
            "--card-logo-color": article.accent,
          } as React.CSSProperties
        }
      />
    );
  }

  return (
    <span className={`media-card-logo-shell ${article.featured ? "media-card-logo-shell-featured" : ""}`}>
      <img src={article.logoSrc} alt={article.outlet} loading="lazy" className="media-card-logo-image" />
    </span>
  );
}

function MediaCard({ article }: { article: MediaArticle }) {
  return (
    <div
      data-media-card
      data-media-featured={article.featured ? "true" : undefined}
      className={`media-scroll-card relative mx-auto w-[calc(100vw-40px)] max-w-full md:mx-0 md:w-auto ${
        article.featured ? "md:col-span-2" : ""
      } ${article.className}`}
    >
      <div className="media-card group">
        <a
          href={article.url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Abrir matéria do ${article.outlet}`}
          className={`media-paper block min-h-[238px] rounded-sm border border-black/10 px-5 pb-8 pt-4 text-left text-[#111827] shadow-[0_18px_45px_rgba(0,0,0,0.26)] outline-none transition ${
            article.featured ? "min-h-[330px] px-6 pb-10 pt-6 lg:min-h-[330px]" : "lg:min-h-[214px]"
          }`}
          style={
            {
              "--paper-accent": article.accent,
              "--paper-rotate": article.rotation,
            } as React.CSSProperties
          }
        >
          <div className="flex items-start justify-between gap-4 border-b border-[#111827]/25 pb-2">
            <MediaOutletBrand article={article} />
            <time className="shrink-0 pt-1 text-[10px] font-bold uppercase tracking-normal text-[#111827]/70">
              06 MAI 2026
            </time>
          </div>

          <p className="mt-4 text-[11px] font-extrabold uppercase tracking-normal text-[var(--paper-accent)]">
            {article.category}
          </p>
          <h3
            className={`mt-2 break-words font-serif font-extrabold tracking-normal text-[#111827] ${
              article.featured
                ? "max-w-[29rem] text-2xl leading-[1.12] sm:text-3xl"
                : "line-clamp-4 text-base leading-[1.2] sm:text-lg"
            }`}
          >
            {mediaTitle}
          </h3>

          {article.featured ? (
            <p className="mt-5 max-w-[27rem] text-sm font-medium leading-6 text-[#263342]">
              Plataforma desenvolvida no dia a dia de instituições de cuidado propõe transformar a gestão com
              tecnologia, simplicidade e foco em pessoas.
            </p>
          ) : null}

          <div className="mt-5 flex items-center justify-between gap-3 text-xs font-semibold text-[#263342]">
            <span>Por {article.outlet}</span>
            <span className="inline-flex items-center gap-1 opacity-0 transition group-hover:opacity-100 group-focus-within:opacity-100">
              Ler
              <ExternalLink className="h-3.5 w-3.5" />
            </span>
          </div>
        </a>
      </div>
    </div>
  );
}

function MediaLogoLink({ article }: { article: MediaArticle }) {
  return (
    <a
      href={article.url}
      target="_blank"
      rel="noreferrer"
      aria-label={`Abrir matéria do ${article.outlet}`}
      className="media-logo-link group inline-flex h-16 shrink-0 items-center justify-center rounded-md px-5 outline-none transition"
    >
      {article.logoSrc ? (
        <img src={article.logoSrc} alt="" loading="lazy" className="media-logo-image" />
      ) : (
        <span className="media-logo-mark font-serif text-2xl font-extrabold leading-none tracking-normal transition">
          {article.outlet}
        </span>
      )}
    </a>
  );
}

function MediaSection() {
  const sectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reducedMotion) {
      return;
    }

    gsap.registerPlugin(ScrollTrigger);

    const context = gsap.context(() => {
      const cards = gsap.utils.toArray<HTMLElement>("[data-media-card]");
      const introItems = gsap.utils.toArray<HTMLElement>("[data-media-intro] > *");
      const logoPanel = document.querySelector<HTMLElement>("[data-media-logo-panel]");
      const desktopOffset = window.matchMedia("(min-width: 1024px)").matches;

      gsap.from(introItems, {
        autoAlpha: 0,
        y: 26,
        duration: 0.72,
        ease: "power3.out",
        stagger: 0.08,
        scrollTrigger: {
          trigger: sectionRef.current,
          start: "top 72%",
        },
      });

      cards.forEach((card, index) => {
        const isFeatured = card.dataset.mediaFeatured === "true";
        const fromX = desktopOffset ? ((index % 3) - 1) * 42 : 0;

        gsap.fromTo(
          card,
          {
            autoAlpha: 0,
            x: fromX,
            y: desktopOffset ? 96 : 48,
            rotate: desktopOffset ? (index % 2 === 0 ? -4 : 4) : 0,
            scale: isFeatured ? 0.9 : 0.86,
          },
          {
            autoAlpha: 1,
            x: 0,
            y: 0,
            rotate: 0,
            scale: 1,
            duration: isFeatured ? 0.95 : 0.78,
            ease: "power3.out",
            scrollTrigger: {
              trigger: card,
              start: desktopOffset ? "top 82%" : "top 88%",
              toggleActions: "play none none reverse",
            },
          },
        );
      });

      if (logoPanel) {
        gsap.from(logoPanel, {
          autoAlpha: 0,
          y: 30,
          duration: 0.72,
          ease: "power3.out",
          scrollTrigger: {
            trigger: logoPanel,
            start: "top 88%",
          },
        });
      }
    }, sectionRef);

    return () => context.revert();
  }, []);

  return (
    <section
      id="midia"
      ref={sectionRef}
      className="relative overflow-hidden bg-[#06162D] px-5 py-16 text-white sm:px-8 lg:py-20"
    >
      <div className="absolute inset-0 bg-[linear-gradient(180deg,#06162D_0%,#071A34_48%,#031025_100%)]" />
      <div className="absolute inset-x-0 top-0 h-px bg-white/12" />
      <div className="absolute inset-x-0 bottom-0 h-px bg-white/12" />

      <div className="relative mx-auto max-w-7xl">
        <div data-media-intro className="mx-auto max-w-3xl text-center">
          {/* <p className="inline-flex items-center gap-2 text-sm font-extrabold uppercase tracking-normal text-[#22D3EE]">
            <Newspaper className="h-4 w-4" />
            Na mídia
          </p> */}
          <h2 className="mx-auto mt-4 max-w-[16rem] text-3xl font-extrabold leading-tight tracking-normal text-white sm:max-w-3xl sm:text-5xl">
            O{" "}
            <span>
              Easy<span className="easycare-care-gradient">Care</span>
            </span>{" "}
            na mídia
          </h2>
          <p className="mx-auto mt-4 max-w-[19rem] text-base leading-7 text-white/72 sm:max-w-2xl sm:text-lg sm:leading-8">
            Veja como veículos de diferentes regiões destacaram nossa história e o impacto da tecnologia na
            gestão do cuidado.
          </p>
        </div>

        <div className="relative mt-11 grid gap-4 md:grid-cols-2 lg:block lg:min-h-[690px] xl:min-h-[720px]">
          <div className="pointer-events-none absolute inset-x-[16%] top-28 hidden h-[180px] bg-[linear-gradient(90deg,rgba(34,211,238,0),rgba(34,211,238,0.28),rgba(34,211,238,0))] blur-3xl lg:block" />
          {featuredMediaArticles.map((article) => (
            <MediaCard key={article.outlet} article={article} />
          ))}
        </div>

        <div
          data-media-logo-panel
          className="mt-8 overflow-hidden rounded-md border border-white/12 bg-white/[0.045] py-5 backdrop-blur"
        >
          <div className="mb-3 flex items-center justify-between gap-4 px-5">
            <p className="text-xs font-bold uppercase tracking-normal text-white/58">
              Veículos que já falaram sobre nós
            </p>
          </div>
          <div className="media-logo-rail">
            <div className="media-logo-track flex w-max items-center gap-3">
              {[...mediaArticles, ...mediaArticles].map((article, index) => (
                <MediaLogoLink key={`${article.url}-${index}`} article={article} />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function LandingPage() {
  const promoQuery = useQuery<PublicPromoStatus>({
    queryKey: ["/api/public/promo-status"],
    queryFn: async () => {
      const res = await fetch("/api/public/promo-status");
      if (!res.ok) throw new Error("Erro ao carregar promoção.");
      return res.json();
    },
    staleTime: 30_000,
  });
  const plansQuery = useQuery<PublicPlansResponse>({
    queryKey: ["/api/public/plans"],
    queryFn: async () => {
      const res = await fetch("/api/public/plans");
      if (!res.ok) throw new Error("Erro ao carregar planos.");
      return res.json();
    },
    staleTime: 60_000,
  });

  const promoActive = Boolean(promoQuery.data?.active);
  const promoLabel = promoQuery.data?.firstMonthPriceLabel || "R$ 1,00";
  const monthlyPlan = plansQuery.data?.plans.find((plan) => plan.id === "monthly");
  const semiannualPlan = plansQuery.data?.plans.find((plan) => plan.id === "semiannual");
  const annualPlan = plansQuery.data?.plans.find((plan) => plan.id === "annual");
  const ctaLabel = promoActive ? `Começar por ${promoLabel}` : "Começar teste grátis";
  const supportWhatsappUrl = useMemo(
    () => buildSupportWhatsappUrl(
      promoActive
        ? `Olá! Quero conhecer o EasyCare e a promoção de ${promoLabel} no primeiro mês.`
        : "Olá! Quero conhecer o EasyCare e começar meu teste grátis.",
    ),
    [promoActive, promoLabel],
  );
  const paymentSteps = useMemo(() => buildPaymentSteps(promoActive), [promoActive]);
  const faqs = useMemo(() => buildFaqs(promoActive, promoLabel), [promoActive, promoLabel]);

  const pricingCards = [
    {
      id: "monthly",
      name: "Mensal",
      patients: monthlyPlan?.patientLimit ?? 30,
      price: monthlyPlan?.formattedAmount,
      hint: "Cobrança mês a mês",
      savings: null as string | null,
      featured: true,
    },
    {
      id: "semiannual",
      name: "Semestral",
      patients: semiannualPlan?.patientLimit ?? 40,
      price: semiannualPlan?.formattedAmount,
      hint: plansQuery.data?.savingsByPlan.semiannual?.formattedMonthlyEquivalent
        ? `≈ ${plansQuery.data.savingsByPlan.semiannual.formattedMonthlyEquivalent}/mês`
        : "Pagamento à vista no período",
      savings: plansQuery.data?.savingsByPlan.semiannual?.percent
        ? `${plansQuery.data.savingsByPlan.semiannual.percent}% off vs mensal`
        : null,
      featured: false,
    },
    {
      id: "annual",
      name: "Anual",
      patients: annualPlan?.patientLimit ?? 60,
      price: annualPlan?.formattedAmount,
      hint: plansQuery.data?.savingsByPlan.annual?.formattedMonthlyEquivalent
        ? `≈ ${plansQuery.data.savingsByPlan.annual.formattedMonthlyEquivalent}/mês`
        : "Pagamento à vista no período",
      savings: plansQuery.data?.savingsByPlan.annual?.percent
        ? `${plansQuery.data.savingsByPlan.annual.percent}% off vs mensal`
        : null,
      featured: false,
    },
  ];

  const promoHeadline = `Ano novo, cuidado organizado: traga sua operação pro EasyCare por apenas ${promoLabel} no primeiro mês`;

  return (
    <div className="min-h-screen bg-white text-[#05203C]">
      {promoActive ? (
        <div className="promo-marquee" aria-label="Promoção de ano novo EasyCare">
          <div className="promo-marquee-track">
            {[0, 1].map((loop) => (
              <div key={loop} className="promo-marquee-group" aria-hidden={loop === 1}>
                {[
                  { icon: true, text: promoHeadline },
                  { icon: false, text: "Cancele quando quiser, sem fidelidade" },
                  { icon: false, text: "Menos planilha. Mais rotina no EasyCare." },
                  { icon: false, text: "Comece 2026 com a operação organizada" },
                ].map((item) => (
                  <span key={`${loop}-${item.text}`} className="promo-marquee-item">
                    {item.icon ? <Gift className="h-4 w-4 shrink-0 text-emerald-700" /> : <span className="promo-marquee-dot" />}
                    {item.text}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      <header className="sticky top-0 z-50 border-b border-[#D8E7F5] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-4 sm:px-8">
          <EasyCareLogo />

          <nav className="hidden items-center gap-1 lg:flex">
            {navItems.map(([label, href]) => (
              <a
                key={label}
                href={href}
                className="rounded-md px-3 py-2 text-sm font-bold text-[#30465F] transition hover:bg-[#EAF5FF] hover:text-[#0B5CAB]"
              >
                {label}
              </a>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <Button asChild variant="outline" className="hidden h-10 rounded-md border-[#B8CBE0] text-[#05203C] sm:inline-flex">
              <Link href="/login">Entrar</Link>
            </Button>
            <Button asChild className="hidden h-10 rounded-md bg-[#0B5CAB] px-4 text-white hover:bg-[#084B8A] sm:inline-flex">
              <Link href="/signup">{promoActive ? `Começar por ${promoLabel}` : "Teste grátis"}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="relative isolate overflow-hidden border-b border-[#D8E7F5] bg-white">
          <img
            src="/landing/easycare-hero.png"
            alt=""
            className="absolute inset-0 -z-10 hidden h-full w-full object-cover lg:block"
            style={{ objectPosition: "64% center" }}
          />
          <div className="absolute inset-0 -z-10 bg-white lg:hidden" />
          <div
            className="absolute inset-0 -z-10 hidden lg:block"
            style={{
              background:
                "linear-gradient(90deg, #ffffff 0%, rgba(255,255,255,0.98) 34%, rgba(255,255,255,0.78) 58%, rgba(255,255,255,0.08) 100%)",
            }}
          />
          <div className="mx-auto flex min-h-[540px] max-w-7xl items-center px-5 py-16 sm:px-8 lg:min-h-[610px]">
            <div className="w-full min-w-0 max-w-2xl">
              {promoActive ? (
                <div className="mb-5 inline-flex max-w-xl rounded-md border border-emerald-200 bg-emerald-50/90 px-3 py-2 text-sm font-extrabold leading-5 text-emerald-800">
                  Ano novo, cuidado organizado. 1º mês por {promoLabel}
                </div>
              ) : null}
              <h1 className="max-w-[20rem] break-words text-3xl font-extrabold leading-tight tracking-normal text-[#05203C] sm:max-w-2xl sm:text-5xl lg:text-6xl">
                Menos planilha. Mais controle da rotina.
              </h1>
              <p className="mt-6 max-w-xl text-lg leading-8 text-[#30465F]">
                Organize pacientes, prontuário, medicação, equipe, ponto eletrônico, escala e financeiro sem depender de papel, WhatsApp e planilhas soltas.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button asChild className="h-12 w-full rounded-md bg-[#0B5CAB] px-6 text-white hover:bg-[#084B8A] sm:w-auto">
                  <Link href="/signup">
                    {ctaLabel}
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
                <Button asChild variant="outline" className="h-12 w-full rounded-md border-[#B8CBE0] bg-white/80 px-6 text-[#05203C] sm:w-auto">
                  <a href={supportWhatsappUrl} target="_blank" rel="noreferrer">
                    Falar no WhatsApp
                    <MessageCircle className="h-4 w-4" />
                  </a>
                </Button>
              </div>
              <div className="mt-7 grid max-w-full gap-3 text-sm font-semibold text-[#53657A] sm:flex sm:flex-wrap">
                {(promoActive
                  ? [`1º mês por ${promoLabel}`, "Cancele quando quiser", "Mesmos recursos em todos os planos"]
                  : ["Sem instalação", "Acesso por perfil", "Pagamento integrado"]
                ).map((item) => (
                  <span key={item} className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#24A148]" />
                    {item}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="bg-[#F7FBFC]">
          <div className="mx-auto grid max-w-7xl divide-y divide-[#D8E7F5] px-5 sm:px-8 md:grid-cols-4 md:divide-x md:divide-y-0">
            {proofItems.map((item) => (
              <div key={item.value} className="py-6 md:px-5">
                <p className="text-sm font-extrabold uppercase text-[#0B5CAB]">{item.value}</p>
                <p className="mt-2 text-base font-bold leading-6 text-[#05203C]">{item.label}</p>
              </div>
            ))}
          </div>
        </section>

        <MediaSection />

        <section id="solucoes" className="bg-white px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="Soluções"
              title="A rotina do atendimento em um só lugar."
              text="O EasyCare ajuda a tirar informações importantes de grupos, cadernos e planilhas, sem complicar o dia da equipe."
              centered
            />
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
              {solutionCards.map((item) => (
                <SolutionCard key={item.title} item={item} />
              ))}
            </div>
          </div>
        </section>

        <section id="plataforma" className="bg-[#F7FBFC] px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="Plataforma"
              title="Veja o EasyCare por dentro."
              text="Passe o mouse na tela e acompanhe o fluxo da operação: dashboard, medicação, ponto e financeiro."
              centered
            />
            <div className="mx-auto mt-10 max-w-5xl">
              <ProductTourDemo />
            </div>
            <div className="mx-auto mt-10 grid max-w-5xl gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {platformRows.map((row) => (
                <div key={row.title}>
                  <p className="text-sm font-extrabold text-[#05203C]">{row.title}</p>
                  <p className="mt-2 text-sm leading-6 text-[#53657A]">{row.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="acessos" className="bg-white px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="Acessos"
              title="Cada perfil entra pelo caminho certo."
              text="Gestor, equipe e família não precisam ver a mesma coisa. O EasyCare separa o acesso por função para proteger dados e simplificar a rotina."
              centered
            />
            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {accessCards.map((item) => (
                <article key={item.title} className="rounded-md border border-[#D8E7F5] bg-[#F7FBFC] p-6">
                  <div className="flex h-12 w-12 items-center justify-center rounded-md bg-white text-[#0B5CAB]">
                    <item.icon className="h-6 w-6" />
                  </div>
                  <h3 className="mt-5 text-2xl font-extrabold tracking-normal text-[#05203C]">{item.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-[#53657A]">{item.text}</p>
                </article>
              ))}
            </div>
            <div className="mt-6 grid gap-4 rounded-md border border-[#D8E7F5] bg-white p-5 md:grid-cols-3">
              {[
                ["Gestor", "Administra indicadores, ponto, financeiro e permissões."],
                ["Equipe", "Registra cuidado, escala, ocorrências, medicação e ponto."],
                ["Família", "Acompanha somente o que a instituição compartilha no portal."],
              ].map(([profile, text]) => (
                <div key={profile} className="flex gap-3">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#24A148]" />
                  <p className="text-sm font-semibold leading-6 text-[#30465F]">
                    <span className="text-[#05203C]">{profile}:</span> {text}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="segmentos" className="bg-[#F7FBFC] px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="Segmentos"
              title="Para quem cuida e administra ao mesmo tempo."
              text="A plataforma atende operações que precisam registrar o cuidado sem perder o controle da equipe e do financeiro."
            />
            <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
              {segmentCards.map((segment) => (
                <article key={segment.title} className="rounded-md border border-[#D8E7F5] bg-white p-5">
                  <segment.icon className="h-7 w-7 text-[#0B5CAB]" />
                  <h3 className="mt-5 text-xl font-extrabold leading-7 tracking-normal text-[#05203C]">{segment.title}</h3>
                  <p className="mt-3 text-sm leading-6 text-[#53657A]">{segment.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="plano" className="bg-white px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-7xl">
            <SectionHeading
              eyebrow="Planos"
              title="Planos para cada tamanho de operação."
              text={
                promoActive
                  ? `Ano novo, cuidado organizado: traga sua operação pro EasyCare por apenas ${promoLabel} no primeiro mês. Todos os planos com os mesmos recursos, sem fidelidade.`
                  : "Escolha mensal, semestral ou anual. Todos com 7 dias grátis e acesso completo. Depois do teste, pague com cartão ou boleto."
              }
              centered
            />

            <div className="mt-10 grid gap-5 lg:grid-cols-3">
              {pricingCards.map((card) => (
                <article
                  key={card.id}
                  className={`rounded-md border p-5 shadow-sm sm:p-6 ${
                    card.featured
                      ? "border-[#0B5CAB] bg-[#F7FBFC] ring-1 ring-[#0B5CAB]/20"
                      : "border-[#D8E7F5] bg-white"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold uppercase text-[#0B5CAB]">{card.name}</p>
                    {card.savings ? (
                      <span className="rounded-md bg-[#EAF5FF] px-2 py-1 text-[11px] font-bold text-[#0B5CAB]">
                        {card.savings}
                      </span>
                    ) : card.featured && promoActive ? (
                      <span className="rounded-md bg-emerald-100 px-2 py-1 text-[11px] font-bold text-emerald-800">
                        Promo 1º mês
                      </span>
                    ) : null}
                  </div>

                  {card.featured && promoActive ? (
                    <div className="mt-4">
                      <div className="flex flex-wrap items-end gap-2">
                        <h3 className="text-4xl font-extrabold tracking-normal text-[#05203C]">{promoLabel}</h3>
                        <span className="mb-1 text-sm font-bold text-[#53657A]">no 1º mês</span>
                      </div>
                      <p className="mt-2 text-sm text-[#53657A]">
                        Até {card.patients} pacientes
                      </p>
                    </div>
                  ) : (
                    <div className="mt-4">
                      <div className="flex flex-wrap items-end gap-2">
                        <h3 className="text-4xl font-extrabold tracking-normal text-[#05203C]">
                          {card.price || (plansQuery.isLoading ? "…" : "Sob consulta")}
                        </h3>
                      </div>
                      <p className="mt-2 text-sm text-[#53657A]">
                        {card.hint} · até {card.patients} pacientes
                      </p>
                    </div>
                  )}

                  <div className="mt-5 grid gap-2">
                    {planFeatures.slice(0, 4).map((feature) => (
                      <span key={feature} className="flex items-center gap-2 text-sm font-semibold text-[#30465F]">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[#24A148]" />
                        {feature}
                      </span>
                    ))}
                    <span className="flex items-center gap-2 text-sm font-semibold text-[#30465F]">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#24A148]" />
                      Todos os módulos inclusos
                    </span>
                  </div>

                  <Button asChild className="mt-6 h-11 w-full rounded-md bg-[#0B5CAB] text-white hover:bg-[#084B8A]">
                    <Link href="/signup">{ctaLabel}</Link>
                  </Button>
                  {card.featured && promoActive ? (
                    <p className="mt-3 text-center text-xs font-semibold text-[#53657A]">
                      Cancele quando quiser, sem fidelidade
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="pagamento" className="easycare-brand-panel px-5 py-16 text-white sm:px-8 lg:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.85fr_1.15fr] lg:items-start">
            <div>
              <p className="text-sm font-extrabold uppercase text-[#86D7FF]">Pagamento e acesso</p>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-normal text-white sm:text-4xl">
                {promoActive ? "Pague R$1 e comece agora." : "Teste agora. Pague depois."}
              </h2>
              <p className="mt-4 text-base leading-7 text-white/72">
                {promoActive
                  ? `Ative com ${promoLabel} no primeiro mês e libere o acesso na hora. Sem fidelidade.`
                  : "O acesso começa no cadastro. Depois do trial, cartão ou boleto mantêm a assinatura em dia."}
              </p>
              <Button asChild className="mt-7 h-12 rounded-md bg-white px-6 text-[#05203C] hover:bg-[#EAF5FF]">
                <Link href="/signup">
                  {ctaLabel}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </Button>
            </div>
            <div className="grid gap-4">
              {paymentSteps.map((step, index) => (
                <div key={step} className="grid gap-4 rounded-md border border-white/15 bg-white/[0.06] p-5 sm:grid-cols-[52px_1fr]">
                  <span className="flex h-12 w-12 items-center justify-center rounded-md bg-[#86D7FF] text-lg font-extrabold text-[#05203C]">
                    {index + 1}
                  </span>
                  <p className="text-base font-semibold leading-7 text-white/85">{step}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-white px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
            <div className="order-2 lg:order-1">
              <div className="grid gap-4 sm:grid-cols-2">
                {[
                  { title: "Prontuário", icon: ClipboardCheck, color: "#0B5CAB" },
                  { title: "Ponto eletrônico", icon: Clock3, color: "#0F766E" },
                  { title: "Medicações", icon: Pill, color: "#24A148" },
                  { title: "Calculadora", icon: Calculator, color: "#F59E0B" },
                  { title: "Financeiro", icon: CreditCard, color: "#7C3AED" },
                  { title: "Segurança", icon: ShieldCheck, color: "#334155" },
                ].map((item) => (
                  <div key={item.title} className="rounded-md border border-[#D8E7F5] bg-[#F7FBFC] p-5">
                    <span className="flex h-11 w-11 items-center justify-center rounded-md bg-white" style={{ color: item.color }}>
                      <item.icon className="h-5 w-5" />
                    </span>
                    <h3 className="mt-5 text-lg font-extrabold tracking-normal text-[#05203C]">{item.title}</h3>
                    <div className="mt-4 h-2 rounded-full bg-white">
                      <div className="h-full rounded-full" style={{ width: item.title === "Financeiro" ? "62%" : "78%", backgroundColor: item.color }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="order-1 lg:order-2">
              <SectionHeading
                eyebrow="No dia a dia"
                title="Menos procura. Mais registro certo."
                text="O sistema foi pensado para a rotina real: consultar informação rápido, registrar o que aconteceu e manter a gestão acompanhando sem depender de mensagens soltas."
              />
              <div className="mt-7 flex flex-col gap-3 sm:flex-row">
                <Button asChild className="h-12 rounded-md bg-[#0B5CAB] px-6 text-white hover:bg-[#084B8A]">
                  <Link href="/signup">{ctaLabel}</Link>
                </Button>
                <Button asChild variant="outline" className="h-12 rounded-md border-[#B8CBE0] px-6 text-[#05203C]">
                  <Link href="/login">Já sou cliente</Link>
                </Button>
              </div>
            </div>
          </div>
        </section>

        <section id="teste" className="bg-[#EAF5FF] px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
            <div>
              <p className="text-sm font-extrabold uppercase text-[#0B5CAB]">
                {promoActive ? "Promo R$1" : "Teste grátis"}
              </p>
              <h2 className="mt-3 text-3xl font-extrabold leading-tight tracking-normal text-[#05203C] sm:text-4xl">
                Comece com sua própria instituição.
              </h2>
              <p className="mt-4 text-base leading-7 text-[#30465F]">
                {promoActive
                  ? `Cadastro self-service. Ative com ${promoLabel} para liberar o acesso. Sem fidelidade.`
                  : "O cadastro é self-service. Você cria a instituição, escolhe cartão ou boleto para depois e já entra com 7 dias grátis."}
              </p>
              <div className="mt-7 grid gap-3 text-sm font-semibold text-[#30465F]">
                {(promoActive
                  ? [
                      `${promoLabel} no 1º mês`,
                      "Cancele quando quiser, sem fidelidade",
                      "Suporte pelo WhatsApp na implantação",
                    ]
                  : [
                      "7 dias grátis liberados na hora",
                      "Cartão ou boleto após o teste",
                      "Suporte pelo WhatsApp na implantação",
                    ]
                ).map((item) => (
                  <span key={item} className="inline-flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#24A148]" />
                    {item}
                  </span>
                ))}
              </div>
              <a
                href={supportWhatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-7 inline-flex items-center gap-2 text-sm font-bold text-[#0B5CAB]"
              >
                <MessageCircle className="h-4 w-4" />
                Suporte: {supportWhatsappDisplay}
              </a>
            </div>
            <TrialCtaPanel promoActive={promoActive} ctaLabel={ctaLabel} />
          </div>
        </section>

        <section id="faq" className="bg-white px-5 py-16 sm:px-8 lg:py-20">
          <div className="mx-auto max-w-4xl">
            <SectionHeading eyebrow="FAQ" title="Perguntas frequentes" centered />
            <div className="mt-10 divide-y divide-[#D8E7F5] rounded-md border border-[#D8E7F5] bg-white">
              {faqs.map((item) => (
                <details key={item.question} className="group p-5">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-base font-extrabold text-[#05203C]">
                    {item.question}
                    <ChevronDown className="h-5 w-5 shrink-0 text-[#5F7085] transition group-open:rotate-180" />
                  </summary>
                  <p className="mt-3 text-sm leading-6 text-[#53657A]">{item.answer}</p>
                </details>
              ))}
            </div>
            <div className="mt-7 flex flex-col items-center justify-center gap-3 rounded-md border border-[#D8E7F5] bg-[#F7FBFC] p-5 text-center sm:flex-row sm:justify-between sm:text-left">
              <div>
                <p className="text-base font-extrabold text-[#05203C]">Ficou alguma dúvida antes de cadastrar?</p>
                <p className="mt-1 text-sm leading-6 text-[#53657A]">
                  {promoActive
                    ? "Fale com o suporte ou comece pela promoção de R$1 no cadastro."
                    : "Fale direto com o suporte ou comece o teste grátis pelo cadastro self-service."}
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Button asChild className="h-11 rounded-md bg-[#0B5CAB] px-5 text-white hover:bg-[#084B8A]">
                  <Link href="/signup">{ctaLabel}</Link>
                </Button>
                <Button asChild variant="outline" className="h-11 rounded-md border-[#B8CBE0] px-5 text-[#05203C]">
                  <a href={supportWhatsappUrl} target="_blank" rel="noreferrer">WhatsApp</a>
                </Button>
              </div>
            </div>
          </div>
        </section>
        <section id="contato" className="relative px-5 py-20 sm:px-8 lg:py-32">
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,rgba(34,211,238,0.22),transparent_35%),radial-gradient(circle_at_30%_80%,rgba(124,58,237,0.18),transparent_38%)]" />
          <div className="relative mx-auto max-w-5xl text-center">
            <h2 className="mx-auto max-w-3xl text-5xl font-semibold leading-tight tracking-normal text-[#05203C] lg:text-6xl">
              Sua operação pode ser mais simples.
            </h2>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-[#53657A]">
              Descubra como o EasyCare pode ajudar sua empresa a organizar processos, reduzir tarefas manuais e oferecer uma experiência melhor para pacientes, profissionais e gestores.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
              <Button asChild className="h-12 rounded-md bg-[#0B5CAB] px-6 text-white hover:bg-[#084B8A]">
                <Link href="/signup">{ctaLabel}</Link>
              </Button>
              <Button asChild variant="outline" className="h-12 rounded-md border-[#B8CBE0] px-6 text-[#05203C]">
                <a href={supportWhatsappUrl} target="_blank" rel="noreferrer">Falar no WhatsApp</a>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#D8E7F5] bg-[#F7FBFC] px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 md:flex-row md:items-center md:justify-between">
          <div>
            <EasyCareLogo />
            <p className="mt-3 text-sm text-[#53657A]">Sistema para rotina, cuidado e gestão.</p>
          </div>
          <div className="flex flex-wrap gap-3 text-sm font-semibold text-[#30465F]">
            <Link href="/login" className="inline-flex items-center gap-2 hover:text-[#0B5CAB]">
              <LockKeyhole className="h-4 w-4" />
              Entrar
            </Link>
            <Link href="/termos" className="inline-flex items-center gap-2 hover:text-[#0B5CAB]">
              Termos
            </Link>
            <Link href="/privacidade" className="inline-flex items-center gap-2 hover:text-[#0B5CAB]">
              Privacidade
            </Link>
            <a href={supportWhatsappUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 hover:text-[#0B5CAB]">
              <MessageCircle className="h-4 w-4" />
              WhatsApp
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
