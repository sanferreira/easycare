import { useStats } from "@/hooks/use-stats";
import { useAuth } from "@/hooks/use-auth";
import { isChristmasSeason } from "@/lib/christmas";
import { useResidents } from "@/hooks/use-residents";
import { useQuery } from "@tanstack/react-query";
import {
  Users,
  BedDouble,
  Pill,
  AlertCircle,
  Calendar,
  TrendingUp,
  Activity,
  ArrowRight,
  ChevronRight,
  Download,
  BarChart2,
  PieChartIcon,
  Clock3,
  LayoutDashboard,
  FileText,
  ChevronDown,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useLocation } from "wouter";
import {
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  Legend,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
} from "recharts";
import { useToast } from "@/hooks/use-toast";
import { ROLE_LABELS } from "@/lib/permissions";
import {
  downloadOperationalReportXlsx,
  printOperationalReport,
  type OperationalReportData,
} from "@/lib/operational-report";
import { cn } from "@/lib/utils";

const BRAND = {
  blue: "#1F6FEB",
  cyan: "#22D3EE",
  green: "#22C55E",
  yellow: "#F59E0B",
  red: "#EF4444",
  slate: "#64748B",
};

function KpiCard({
  title,
  value,
  desc,
  icon: Icon,
  color,
  to,
  alert = false,
}: {
  title: string;
  value: string | number;
  desc: string;
  icon: LucideIcon;
  color: string;
  to: string;
  alert?: boolean;
}) {
  const [, navigate] = useLocation();
  return (
    <button
      type="button"
      onClick={() => navigate(to)}
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border bg-card/80 px-4 py-4 text-left shadow-sm transition-all hover:shadow-md",
        alert ? "border-amber-200/80 hover:border-amber-300" : "border-border/60 hover:border-border",
      )}
      data-testid={`kpi-card-${title.toLowerCase().replace(/\s+/g, "-")}`}
    >
      <div
        className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.07]"
        style={{ background: color }}
      />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-8 w-8 items-center justify-center rounded-xl"
          style={{ background: `${color}16` }}
        >
          <Icon className="h-4 w-4" style={{ color }} />
        </div>
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</p>
      </div>
      <p
        className="mt-3 text-2xl font-semibold tracking-tight text-foreground"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {value}
      </p>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <p className="truncate text-xs text-muted-foreground">{desc}</p>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/50" />
      </div>
    </button>
  );
}

function Panel({
  title,
  icon: Icon,
  actionLabel,
  onAction,
  children,
  className,
}: {
  title: string;
  icon?: LucideIcon;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm", className)}>
      <div className="flex items-center justify-between gap-2 border-b border-border/70 px-4 py-3">
        <div className="flex min-w-0 items-center gap-2">
          {Icon && <Icon className="h-4 w-4 shrink-0 text-primary" />}
          <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
        </div>
        {actionLabel && onAction && (
          <button
            type="button"
            onClick={onAction}
            className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary transition-colors hover:text-primary/80"
          >
            {actionLabel}
            <ArrowRight className="h-3 w-3" />
          </button>
        )}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

function EmptyState({
  title,
  text,
  actionLabel,
  to,
  icon: Icon = AlertCircle,
}: {
  title: string;
  text: string;
  actionLabel: string;
  to: string;
  icon?: LucideIcon;
}) {
  const [, navigate] = useLocation();
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">{text}</p>
      <Button variant="outline" size="sm" className="mt-4 h-8 gap-2 rounded-lg" onClick={() => navigate(to)}>
        {actionLabel}
        <ArrowRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-lg">
      {label && <p className="mb-1 font-semibold text-foreground">{label}</p>}
      {payload.map((p: any, i: number) => (
        <p key={i} style={{ color: p.color ?? p.fill }}>
          {p.name}:{" "}
          <span className="font-semibold">
            {typeof p.value === "number" && p.name?.toLowerCase().includes("r$")
              ? `R$ ${p.value.toLocaleString("pt-BR")}`
              : p.value}
          </span>
        </p>
      ))}
    </div>
  );
};

const CustomPieLabel = ({ cx, cy, midAngle, innerRadius, outerRadius, percent }: any) => {
  if (percent < 0.07) return null;
  const RADIAN = Math.PI / 180;
  const radius = innerRadius + (outerRadius - innerRadius) * 0.55;
  const x = cx + radius * Math.cos(-midAngle * RADIAN);
  const y = cy + radius * Math.sin(-midAngle * RADIAN);
  return (
    <text x={x} y={y} fill="white" textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700}>
      {`${(percent * 100).toFixed(0)}%`}
    </text>
  );
};

export default function Dashboard() {
  const { data: stats, isLoading } = useStats();
  const { user } = useAuth();
  const { data: residents = [] } = useResidents({ status: "active" });
  const [, navigate] = useLocation();
  const { toast } = useToast();

  const { data: shifts = [] } = useQuery<any[]>({
    queryKey: ["/api/shift-assignments"],
    queryFn: async () => {
      const res = await fetch("/api/shift-assignments", { credentials: "include" });
      if (!res.ok) throw new Error("Erro");
      return res.json();
    },
  });

  const { data: fees = [] } = useQuery<any[]>({
    queryKey: ["/api/monthly-fees"],
    queryFn: async () => {
      const res = await fetch("/api/monthly-fees", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: occurrences = [] } = useQuery<any[]>({
    queryKey: ["/api/occurrences"],
    queryFn: async () => {
      const res = await fetch("/api/occurrences", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: medications = [] } = useQuery<any[]>({
    queryKey: ["/api/medications"],
    queryFn: async () => {
      const res = await fetch("/api/medications", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: staff = [] } = useQuery<any[]>({
    queryKey: ["/api/staff", "dashboard-health"],
    queryFn: async () => {
      const res = await fetch("/api/staff", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const now = new Date();
  const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  const nextMonthStart = new Date(now.getFullYear(), now.getMonth() + 1, 1, 0, 0, 0, 0);
  const activeShifts = shifts.filter((s: any) => now >= new Date(s.startTime) && now <= new Date(s.endTime));
  const shiftsThisMonth = shifts.filter((s: any) => {
    const start = new Date(s.startTime);
    return start >= currentMonthStart && start < nextMonthStart;
  });
  const activeStaff = staff.filter((member: any) => member.active !== false);
  const hour = now.getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 18 ? "Boa tarde" : "Boa noite";
  const timeClockPendingTotal =
    (stats?.timeClockPendingApprovals ?? 0) +
    (stats?.timeClockPendingAdjustments ?? 0) +
    (stats?.timeClockIncompleteToday ?? 0) +
    (stats?.timeClockOutOfRangeToday ?? 0);
  const totalResidents = stats?.totalResidents ?? 0;
  const activeContracts = stats?.activeContracts ?? 0;
  const financialPendingTotal = fees.filter((fee: any) => fee.status === "pending" || fee.status === "overdue").length;
  const firstName = user?.name?.split(" ")[0] ?? "usuário";

  const setupGaps = [
    totalResidents === 0 ? { label: "Cadastrar pacientes", to: "/residents" } : null,
    activeStaff.length === 0 ? { label: "Cadastrar equipe", to: "/staff" } : null,
    shiftsThisMonth.length === 0 ? { label: "Montar escala do mês", to: "/escalas" } : null,
    financialPendingTotal === 0 && activeContracts === 0 ? { label: "Configurar financeiro", to: "/financeiro" } : null,
  ].filter(Boolean) as Array<{ label: string; to: string }>;

  const feePieData = (() => {
    const groups = { paid: 0, pending: 0, overdue: 0 };
    fees.forEach((f: any) => {
      if (f.status in groups) groups[f.status as keyof typeof groups]++;
    });
    return [
      { name: "Pagos", value: groups.paid, color: BRAND.green },
      { name: "Pendentes", value: groups.pending, color: BRAND.yellow },
      { name: "Vencidos", value: groups.overdue, color: BRAND.red },
    ].filter((d) => d.value > 0);
  })();

  const occurrenceBarData = (() => {
    const map: Record<string, { low: number; medium: number; high: number }> = {};
    occurrences.forEach((o: any) => {
      if (!map[o.type]) map[o.type] = { low: 0, medium: 0, high: 0 };
      if (o.severity in map[o.type]) map[o.type][o.severity as keyof typeof map[string]]++;
    });
    return Object.entries(map).map(([type, counts]) => ({
      type: type.length > 12 ? type.slice(0, 12) + "…" : type,
      Baixa: counts.low,
      Média: counts.medium,
      Alta: counts.high,
    }));
  })();

  const feeAmountData = (() => {
    const months: Record<string, { name: string; Pagos: number; Pendentes: number; Vencidos: number }> = {};
    fees.forEach((f: any) => {
      const m = f.referenceMonth ?? format(new Date(f.createdAt), "yyyy-MM");
      const [yr, mo] = m.split("-");
      const label = format(new Date(Number(yr), Number(mo) - 1, 1), "MMM/yy", { locale: ptBR });
      if (!months[m]) months[m] = { name: label, Pagos: 0, Pendentes: 0, Vencidos: 0 };
      const val = (f.amount ?? 0) + (f.fine ?? 0) - (f.discount ?? 0);
      if (f.status === "paid") months[m].Pagos += val;
      if (f.status === "pending") months[m].Pendentes += val;
      if (f.status === "overdue") months[m].Vencidos += val;
    });
    return Object.values(months);
  })();

  function buildReportData(): OperationalReportData | null {
    if (!stats) return null;

    const activeMedications = medications.filter((m: any) => m.status === "active");
    const openOccurrences = occurrences.filter((o: any) => o.status === "open");
    const feeTotals = fees.reduce(
      (acc: { paid: number; pending: number; overdue: number; paidCount: number; pendingCount: number; overdueCount: number }, fee: any) => {
        const amount = Number(fee.amount ?? 0) + Number(fee.fine ?? 0) - Number(fee.discount ?? 0);
        if (fee.status === "paid") {
          acc.paid += amount;
          acc.paidCount += 1;
        } else if (fee.status === "pending") {
          acc.pending += amount;
          acc.pendingCount += 1;
        } else if (fee.status === "overdue") {
          acc.overdue += amount;
          acc.overdueCount += 1;
        }
        return acc;
      },
      { paid: 0, pending: 0, overdue: 0, paidCount: 0, pendingCount: 0, overdueCount: 0 },
    );

    return {
      organizationName: user?.organizationName?.trim() || "Organização EasyCare",
      generatedBy: user?.name?.trim() || "usuário",
      generatedAt: now,
      summary: {
        totalResidents: stats.totalResidents,
        capacity: stats.capacity,
        occupancyRate: stats.occupancyRate,
        activeStaff: activeStaff.length,
        activeMedications: stats.activeMedications,
        overdueMedicationDoses: stats.overdueMedicationDoses,
        timeClockPending: timeClockPendingTotal,
        activeShifts: activeShifts.length,
        shiftsThisMonth: shiftsThisMonth.length,
        openOccurrences: stats.pendingOccurrences ?? openOccurrences.length,
        feesPaidCount: feeTotals.paidCount,
        feesPaidAmount: feeTotals.paid,
        feesPendingCount: feeTotals.pendingCount,
        feesPendingAmount: feeTotals.pending,
        feesOverdueCount: feeTotals.overdueCount,
        feesOverdueAmount: feeTotals.overdue,
      },
      residents: [...residents]
        .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name), "pt-BR"))
        .map((r: any) => ({
          name: r.name,
          roomNumber: r.roomNumber,
          admissionDate: r.admissionDate,
          allergies: r.allergies,
          contactName: r.contactName,
        })),
      fees: [...fees]
        .sort((a: any, b: any) => String(b.referenceMonth ?? "").localeCompare(String(a.referenceMonth ?? "")))
        .map((f: any) => ({
          residentName: f.residentName,
          referenceMonth: f.referenceMonth,
          amount: Number(f.amount ?? 0) + Number(f.fine ?? 0) - Number(f.discount ?? 0),
          status: f.status,
          paidAt: f.paidAt,
        })),
      medications: [...activeMedications]
        .sort((a: any, b: any) => String(a.residentName).localeCompare(String(b.residentName), "pt-BR"))
        .map((m: any) => ({
          residentName: m.residentName,
          name: m.name,
          dosage: m.dosage,
          frequency: m.frequency,
        })),
      occurrences: [...openOccurrences]
        .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((o: any) => ({
          residentName: o.residentName,
          type: o.type,
          description: o.description,
          severity: o.severity,
          createdAt: o.createdAt,
        })),
      shifts: activeShifts.map((s: any) => ({
        staffName: s.staffName,
        residentName: s.residentName,
        startTime: s.startTime,
        endTime: s.endTime,
        type: s.shiftType ?? s.type,
      })),
      staff: [...activeStaff]
        .sort((a: any, b: any) => String(a.name).localeCompare(String(b.name), "pt-BR"))
        .map((member: any) => ({
          name: member.name,
          roleLabel: ROLE_LABELS[member.role] ?? member.roleLabel ?? member.role ?? "—",
        })),
    };
  }

  async function handlePrintReport() {
    const data = buildReportData();
    if (!data) return;
    const printed = await printOperationalReport(data);
    if (!printed) {
      toast({ variant: "destructive", title: "Não foi possível abrir o relatório." });
      return;
    }
    toast({
      title: "Relatório pronto",
      description: "Na impressão, use “Salvar como PDF” para arquivar.",
    });
  }

  async function handleDownloadExcelReport() {
    const data = buildReportData();
    if (!data) return;
    try {
      const filename = await downloadOperationalReportXlsx(data);
      toast({
        title: "Excel baixado",
        description: filename,
      });
    } catch {
      toast({
        variant: "destructive",
        title: "Não foi possível gerar o Excel",
        description: "Tente novamente em alguns segundos.",
      });
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-32 rounded-3xl bg-muted" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-28 rounded-2xl bg-muted" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="h-72 rounded-2xl bg-muted lg:col-span-2" />
          <div className="h-72 rounded-2xl bg-muted" />
        </div>
      </div>
    );
  }

  if (!stats) return null;

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <LayoutDashboard className="h-3 w-3" />
              {format(now, "EEEE, d 'de' MMMM", { locale: ptBR })}
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              {greeting}, {firstName}
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              {user?.organizationName
                ? `Visão geral de ${user.organizationName}`
                : "Visão geral da operação de hoje"}
            </p>
            {isChristmasSeason() ? (
              <p className="max-w-xl text-sm font-medium text-foreground">
                Feliz Natal! O Cadu deseja paz, saúde e coisas boas para você e para todos que vocês cuidam.
              </p>
            ) : null}
          </div>

          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <div className="flex w-full sm:w-auto">
              <Button
                size="sm"
                className="h-9 flex-1 justify-center gap-2 rounded-l-xl rounded-r-none sm:flex-none"
                onClick={() => void handlePrintReport()}
                data-testid="button-download-report"
              >
                <FileText className="h-4 w-4" />
                Relatório
              </Button>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="sm"
                    variant="default"
                    className="h-9 rounded-l-none rounded-r-xl border-l border-primary-foreground/20 px-2"
                    aria-label="Mais opções de relatório"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => void handlePrintReport()}>
                    <FileText className="mr-2 h-4 w-4" />
                    Abrir PDF / impressão
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => void handleDownloadExcelReport()}>
                    <Download className="mr-2 h-4 w-4" />
                    Baixar Excel (.xlsx)
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <button
              type="button"
              onClick={() => navigate("/escalas")}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-xl border border-border/70 bg-background/70 px-3 text-sm font-medium text-foreground backdrop-blur transition hover:border-primary/30 hover:bg-background"
              data-testid="button-active-shifts-header"
            >
              <span
                className={cn(
                  "h-2 w-2 shrink-0 rounded-full",
                  activeShifts.length > 0 ? "bg-emerald-500 animate-pulse" : "bg-muted-foreground/40",
                )}
              />
              {activeShifts.length > 0
                ? `${activeShifts.length} ${activeShifts.length === 1 ? "plantão" : "plantões"} agora`
                : "Sem plantão ativo"}
              <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          title="Pacientes"
          value={stats.totalResidents}
          desc={`${stats.occupancyRate}% · ${stats.totalResidents}/${stats.capacity} vagas`}
          icon={Users}
          color={BRAND.blue}
          to="/residents"
        />
        <KpiCard
          title="Medicações"
          value={stats.activeMedications}
          desc="Prescrições ativas"
          icon={Pill}
          color={BRAND.green}
          to="/prontuario"
        />
        <KpiCard
          title="Doses atrasadas"
          value={stats.overdueMedicationDoses}
          desc="Pendentes até agora"
          icon={AlertCircle}
          color={stats.overdueMedicationDoses > 0 ? BRAND.red : BRAND.slate}
          to="/prontuario"
          alert={stats.overdueMedicationDoses > 0}
        />
        <KpiCard
          title="Ponto"
          value={timeClockPendingTotal}
          desc={timeClockPendingTotal > 0 ? "Pendências para revisar" : "Sem pendências"}
          icon={Clock3}
          color={timeClockPendingTotal > 0 ? BRAND.red : BRAND.cyan}
          to="/ponto-eletronico"
          alert={timeClockPendingTotal > 0}
        />
        <KpiCard
          title="Plantões"
          value={activeShifts.length}
          desc={`${shiftsThisMonth.length} no mês`}
          icon={Activity}
          color={BRAND.cyan}
          to="/escalas"
        />
      </div>

      {(timeClockPendingTotal > 0 || setupGaps.length > 0) && (
        <div className="space-y-3">
          {timeClockPendingTotal > 0 && (
            <button
              type="button"
              onClick={() => navigate("/ponto-eletronico")}
              className="flex w-full flex-col gap-2 rounded-2xl border border-amber-200/80 bg-amber-50/80 px-4 py-3 text-left text-amber-900 transition hover:border-amber-300 sm:flex-row sm:items-center sm:justify-between"
              data-testid="alert-time-clock-pending"
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-amber-100">
                  <Clock3 className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Pendências de ponto</p>
                  <p className="mt-0.5 text-xs text-amber-800/80">
                    {(stats.timeClockPendingApprovals ?? 0)} batida(s) ·{" "}
                    {(stats.timeClockPendingAdjustments ?? 0)} ajuste(s) ·{" "}
                    {(stats.timeClockIncompleteToday ?? 0)} jornada(s) incompleta(s) ·{" "}
                    {(stats.timeClockOutOfRangeToday ?? 0)} fora do raio
                  </p>
                </div>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold">
                Abrir ponto
                <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </button>
          )}

          {setupGaps.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">Para começar bem</p>
                <p className="text-xs text-muted-foreground">Complete estes passos para a operação rodar redonda.</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {setupGaps.map((gap) => (
                  <button
                    key={gap.label}
                    type="button"
                    onClick={() => navigate(gap.to)}
                    className="inline-flex h-8 items-center rounded-lg border border-border/70 bg-muted/30 px-2.5 text-xs font-medium text-foreground transition hover:border-primary/30 hover:bg-primary/5"
                  >
                    {gap.label}
                    <ChevronRight className="ml-1 h-3 w-3 opacity-50" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Financeiro por competência"
          icon={BarChart2}
          actionLabel="Ver financeiro"
          onAction={() => navigate("/financeiro")}
        >
          {feeAmountData.length === 0 ? (
            <EmptyState
              title="Sem dados financeiros ainda"
              text="Cadastre contratos e mensalidades para ver recebimentos e pendências."
              actionLabel="Abrir financeiro"
              to="/financeiro"
              icon={BarChart2}
            />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={feeAmountData} margin={{ top: 4, right: 4, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 10, fill: "hsl(var(--muted-foreground))" }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={(v) => `R$${(v / 1000).toFixed(0)}k`}
                />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 8 }} />
                <Bar dataKey="Pagos" fill={BRAND.green} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Pendentes" fill={BRAND.yellow} radius={[4, 4, 0, 0]} maxBarSize={36} />
                <Bar dataKey="Vencidos" fill={BRAND.red} radius={[4, 4, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </Panel>

        <Panel title="Mensalidades" icon={PieChartIcon} actionLabel="Detalhes" onAction={() => navigate("/financeiro")}>
          {feePieData.length === 0 ? (
            <EmptyState
              title="Sem mensalidades"
              text="Quando houver cobranças, o status aparece aqui."
              actionLabel="Cadastrar"
              to="/financeiro"
              icon={PieChartIcon}
            />
          ) : (
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie
                  data={feePieData}
                  cx="50%"
                  cy="48%"
                  innerRadius={52}
                  outerRadius={82}
                  paddingAngle={3}
                  dataKey="value"
                  labelLine={false}
                  label={<CustomPieLabel />}
                >
                  {feePieData.map((entry, i) => (
                    <Cell key={i} fill={entry.color} stroke="transparent" />
                  ))}
                </Pie>
                <Tooltip content={<CustomTooltip />} />
                <Legend
                  iconType="circle"
                  iconSize={8}
                  wrapperStyle={{ fontSize: 11, paddingTop: 4 }}
                  formatter={(value, entry: any) => (
                    <span style={{ color: "hsl(var(--foreground))" }}>
                      {value}{" "}
                      <span style={{ color: entry.color, fontWeight: 700 }}>({entry.payload.value})</span>
                    </span>
                  )}
                />
              </PieChart>
            </ResponsiveContainer>
          )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel
          className="lg:col-span-2"
          title="Pacientes recentes"
          icon={Users}
          actionLabel="Ver todos"
          onAction={() => navigate("/residents")}
        >
          {residents.length === 0 ? (
            <EmptyState
              title="Nenhum paciente ativo"
              text="Cadastre o primeiro paciente para liberar prontuário, medicações e contrato."
              actionLabel="Cadastrar paciente"
              to="/residents"
              icon={Users}
            />
          ) : (
            <div className="-mx-1 divide-y divide-border/50">
              {residents.slice(0, 6).map((r: any) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => navigate("/residents")}
                  className="flex w-full items-center gap-3 px-1 py-2.5 text-left transition-colors hover:bg-muted/30"
                  data-testid={`row-resident-${r.id}`}
                >
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white"
                    style={{ background: "linear-gradient(135deg, #1F6FEB, #22D3EE)" }}
                  >
                    {r.name.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{r.name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {r.roomNumber ? `Quarto ${r.roomNumber}` : "Sem quarto"}
                    </p>
                  </div>
                  <Badge
                    variant={r.status === "active" ? "secondary" : "outline"}
                    className="h-5 shrink-0 rounded-md px-1.5 text-[10px]"
                  >
                    {r.status === "active" ? "Ativo" : r.status}
                  </Badge>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" />
                </button>
              ))}
            </div>
          )}
        </Panel>

        <div className="space-y-4">
          <Panel title="Plantões agora" icon={Calendar} actionLabel="Escalas" onAction={() => navigate("/escalas")}>
            {activeShifts.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
                <p className="text-sm font-semibold text-foreground">Nenhum plantão ativo</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Confira se as escalas do mês já foram criadas.
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-3 h-8 gap-1.5 rounded-lg"
                  onClick={() => navigate("/escalas")}
                >
                  Gerenciar
                  <ArrowRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <div className="max-h-[280px] space-y-2 overflow-y-auto">
                {activeShifts.map((s: any) => {
                  const start = new Date(s.startTime);
                  const end = new Date(s.endTime);
                  const sameDay = format(start, "ddMM") === format(end, "ddMM");
                  return (
                    <div
                      key={s.id}
                      className="flex items-start gap-2.5 rounded-xl border border-border/60 bg-muted/20 px-3 py-2.5"
                    >
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-emerald-500 animate-pulse" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-foreground">{s.staffName}</p>
                        {s.residentName && (
                          <p className="truncate text-[11px] text-muted-foreground">Cuidando: {s.residentName}</p>
                        )}
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {sameDay
                            ? `${format(start, "dd/MM")} · ${format(start, "HH:mm")} — ${format(end, "HH:mm")}`
                            : `${format(start, "dd/MM HH:mm")} — ${format(end, "dd/MM HH:mm")}`}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>

          <Panel
            title="Ocorrências"
            icon={AlertCircle}
            actionLabel="Ver"
            onAction={() => navigate("/residents")}
          >
            {occurrenceBarData.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center">
                <p className="text-sm font-semibold text-foreground">Nenhuma ocorrência</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Quando a equipe registrar, aparecem por tipo e gravidade.
                </p>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={150}>
                <BarChart data={occurrenceBarData} margin={{ top: 4, right: 0, left: -20, bottom: 0 }}>
                  <XAxis
                    dataKey="type"
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                    axisLine={false}
                    tickLine={false}
                    allowDecimals={false}
                  />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey="Baixa" stackId="a" fill={BRAND.green} maxBarSize={28} />
                  <Bar dataKey="Média" stackId="a" fill={BRAND.yellow} maxBarSize={28} />
                  <Bar dataKey="Alta" stackId="a" fill={BRAND.red} radius={[4, 4, 0, 0]} maxBarSize={28} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Panel>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            label: "Ocupação",
            value: `${stats.occupancyRate}%`,
            hint: `${stats.totalResidents} de ${stats.capacity}`,
            icon: BedDouble,
            color: BRAND.blue,
            to: "/residents",
          },
          {
            label: "Equipe ativa",
            value: activeStaff.length,
            hint: "Colaboradores operacionais",
            icon: Users,
            color: BRAND.cyan,
            to: "/staff",
          },
          {
            label: "Ocorrências abertas",
            value: stats.pendingOccurrences,
            hint: "Aguardando resolução",
            icon: AlertCircle,
            color: stats.pendingOccurrences > 0 ? BRAND.yellow : BRAND.slate,
            to: "/residents",
          },
          {
            label: "Mensalidades vencidas",
            value: stats.overdueFeesCount ?? 0,
            hint: "Cobranças em atraso",
            icon: TrendingUp,
            color: (stats.overdueFeesCount ?? 0) > 0 ? BRAND.red : BRAND.slate,
            to: "/financeiro",
          },
        ].map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => navigate(item.to)}
            className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3 text-left shadow-sm transition hover:border-border hover:shadow-md"
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ background: `${item.color}16` }}
            >
              <item.icon className="h-4 w-4" style={{ color: item.color }} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{item.label}</p>
              <p className="mt-0.5 text-lg font-semibold tracking-tight text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                {item.value}
              </p>
              <p className="truncate text-[11px] text-muted-foreground">{item.hint}</p>
            </div>
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground/40" />
          </button>
        ))}
      </div>
    </div>
  );
}
