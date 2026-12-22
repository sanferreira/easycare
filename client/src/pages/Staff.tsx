import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useStaff, useCreateStaff, useUpdateStaff } from "@/hooks/use-staff";
import { useEnvironmentSettings } from "@/hooks/use-environment-settings";
import { useAuth } from "@/hooks/use-auth";
import { canEditRoute } from "@/lib/permissions";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  CalendarClock,
  Download,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserRound,
  Users,
} from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { staffFormSchema, type StaffFormInput, type StaffMember } from "@shared/schema";
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  getShiftProfileRule,
  normalizeShiftProfileKey,
  type ShiftProfileRule,
} from "@shared/environment";
import { fetchAddressByCep, formatCepAddressLine } from "@/lib/cep";
import { digitsOnly, maskCep, maskCnpj, maskCpf, maskPhoneBR } from "@/lib/masks";
import { imageFileToDataUrl } from "@/lib/imageUpload";
import { downloadDataUrlFile, openDataUrlFile } from "@/lib/files";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type WeekdayKey =
  | "sunday"
  | "monday"
  | "tuesday"
  | "wednesday"
  | "thursday"
  | "friday"
  | "saturday";

type WorkScheduleSlot = {
  start: string;
  end: string;
};

type WorkScheduleRule = {
  enabled: boolean;
  slots: WorkScheduleSlot[];
};

type ProfileCycleStartType = "12h_manha" | "12h_noite" | null;

type WorkScheduleConfig = {
  version: 1;
  weekly: Record<WeekdayKey, WorkScheduleRule>;
  oddDays: WorkScheduleRule;
  evenDays: WorkScheduleRule;
  blockedDates: string[];
  profileCycleStart: ProfileCycleStartType;
};

type ShiftProfileOption = {
  value: string;
  label: string;
  description: string;
};

const WEEKDAY_ROWS: Array<{ key: WeekdayKey; label: string }> = [
  { key: "sunday", label: "Domingo" },
  { key: "monday", label: "Segunda" },
  { key: "tuesday", label: "Terca" },
  { key: "wednesday", label: "Quarta" },
  { key: "thursday", label: "Quinta" },
  { key: "friday", label: "Sexta" },
  { key: "saturday", label: "Sabado" },
];

const DEFAULT_SLOT: WorkScheduleSlot = { start: "08:00", end: "17:00" };
const MINUTES_IN_DAY = 24 * 60;

const createRule = (enabled = false): WorkScheduleRule => ({
  enabled,
  slots: enabled ? [{ ...DEFAULT_SLOT }] : [],
});

const createEmptyWorkSchedule = (): WorkScheduleConfig => ({
  version: 1,
  weekly: createEmptyWeeklySchedule(),
  oddDays: createRule(false),
  evenDays: createRule(false),
  blockedDates: [],
  profileCycleStart: null,
});

const createEmptyWeeklySchedule = (): Record<WeekdayKey, WorkScheduleRule> => ({
  sunday: createRule(false),
  monday: createRule(false),
  tuesday: createRule(false),
  wednesday: createRule(false),
  thursday: createRule(false),
  friday: createRule(false),
  saturday: createRule(false),
});

const DATE_KEY_REGEX = /^\d{4}-(0[1-9]|1[0-2])-([0][1-9]|[12]\d|3[01])$/;

const isValidClock = (value: string): boolean => /^([01]\d|2[0-3]):([0-5]\d)$/.test(value);

const normalizeRule = (raw: unknown): WorkScheduleRule => {
  if (!raw || typeof raw !== "object") return createRule(false);
  const candidate = raw as { enabled?: unknown; slots?: unknown };
  const slots = Array.isArray(candidate.slots)
    ? candidate.slots
        .map((slot) => {
          if (!slot || typeof slot !== "object") return null;
          const current = slot as { start?: unknown; end?: unknown };
          if (typeof current.start !== "string" || typeof current.end !== "string") return null;
          if (!isValidClock(current.start) || !isValidClock(current.end)) return null;
          return { start: current.start, end: current.end };
        })
        .filter((slot): slot is WorkScheduleSlot => !!slot)
    : [];
  const enabled = Boolean(candidate.enabled);
  return {
    enabled,
    slots: enabled ? (slots.length > 0 ? slots : [{ ...DEFAULT_SLOT }]) : slots,
  };
};

const parseWorkSchedule = (value?: string | null): WorkScheduleConfig => {
  const emptySchedule = createEmptyWorkSchedule();
  if (!value || typeof value !== "string") return emptySchedule;
  try {
    const parsed = JSON.parse(value) as Record<string, unknown>;
    const rawWeekly = parsed.weekly && typeof parsed.weekly === "object"
      ? (parsed.weekly as Record<string, unknown>)
      : {};
    return {
      version: 1,
      weekly: WEEKDAY_ROWS.reduce<Record<WeekdayKey, WorkScheduleRule>>((acc, day) => {
        acc[day.key] = normalizeRule(rawWeekly[day.key]);
        return acc;
      }, {} as Record<WeekdayKey, WorkScheduleRule>),
      oddDays: normalizeRule(parsed.oddDays),
      evenDays: normalizeRule(parsed.evenDays),
      blockedDates: Array.isArray(parsed.blockedDates)
        ? parsed.blockedDates
            .filter((date): date is string => typeof date === "string" && DATE_KEY_REGEX.test(date))
            .filter((date, index, source) => source.indexOf(date) === index)
            .sort()
        : [],
      profileCycleStart:
        parsed.profileCycleStart === "12h_manha" || parsed.profileCycleStart === "12h_noite"
          ? parsed.profileCycleStart
          : null,
    };
  } catch {
    return emptySchedule;
  }
};

const hasAnyWorkSchedule = (schedule: WorkScheduleConfig): boolean => {
  const weeklyHasEntries = WEEKDAY_ROWS.some((day) => {
    const rule = schedule.weekly[day.key];
    return rule.enabled && rule.slots.length > 0;
  });
  const oddHasEntries = schedule.oddDays.enabled && schedule.oddDays.slots.length > 0;
  const evenHasEntries = schedule.evenDays.enabled && schedule.evenDays.slots.length > 0;
  return weeklyHasEntries || oddHasEntries || evenHasEntries || schedule.blockedDates.length > 0;
};

const hasWorkScheduleMetadata = (schedule: WorkScheduleConfig): boolean =>
  schedule.profileCycleStart === "12h_manha" || schedule.profileCycleStart === "12h_noite";

function getRuleDurationHours(rule: ShiftProfileRule): number | null {
  const value = Number(rule.exactShiftHours ?? 0);
  if (!rule.enabled || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

function clockToMinutes(value: string): number | null {
  if (!isValidClock(value)) return null;
  const [hours, minutes] = value.split(":").map(Number);
  return (hours * 60) + minutes;
}

function minutesToClock(value: number): string {
  const normalized = ((Math.round(value) % MINUTES_IN_DAY) + MINUTES_IN_DAY) % MINUTES_IN_DAY;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

function addHoursToClock(value: string, hours: number): string | null {
  const baseMinutes = clockToMinutes(value);
  if (baseMinutes === null) return null;
  return minutesToClock(baseMinutes + (hours * 60));
}

function subtractHoursFromClock(value: string, hours: number): string | null {
  const baseMinutes = clockToMinutes(value);
  if (baseMinutes === null) return null;
  return minutesToClock(baseMinutes - (hours * 60));
}

function getDefaultSlotForRule(rule: ShiftProfileRule, cycleStart: ProfileCycleStartType): WorkScheduleSlot {
  const durationHours = getRuleDurationHours(rule);
  if (!durationHours) return { ...DEFAULT_SLOT };
  const start =
    cycleStart === "12h_noite"
      ? "19:00"
      : cycleStart === "12h_manha"
        ? "07:00"
        : DEFAULT_SLOT.start;
  return {
    start,
    end: addHoursToClock(start, durationHours) ?? DEFAULT_SLOT.end,
  };
}

function updateSlotStartForRule(slot: WorkScheduleSlot, start: string, rule: ShiftProfileRule): WorkScheduleSlot {
  const durationHours = getRuleDurationHours(rule);
  return {
    ...slot,
    start,
    end: durationHours ? (addHoursToClock(start, durationHours) ?? slot.end) : slot.end,
  };
}

function updateSlotEndForRule(slot: WorkScheduleSlot, end: string, rule: ShiftProfileRule): WorkScheduleSlot {
  const durationHours = getRuleDurationHours(rule);
  return {
    ...slot,
    start: durationHours ? (subtractHoursFromClock(end, durationHours) ?? slot.start) : slot.start,
    end,
  };
}

const validateRule = (rule: WorkScheduleRule, fixedDurationHours: number | null = null): boolean =>
  !rule.enabled
  || (rule.slots.length > 0
    && rule.slots.every((slot) =>
      isValidClock(slot.start)
      && isValidClock(slot.end)
      && (slot.start !== slot.end || fixedDurationHours === 24),
    ));

function normalizeEmploymentType(value?: string | null): "clt" | "pj" | "autonomo" {
  const normalized = String(value || "").trim().toLowerCase();
  if (normalized === "pj") return "pj";
  if (normalized === "autonomo" || normalized === "autônomo") return "autonomo";
  return "clt";
}

function requiresCpf(employmentType: "clt" | "pj" | "autonomo") {
  return employmentType === "clt" || employmentType === "autonomo";
}

function employmentTypeLabel(value?: string | null) {
  const type = normalizeEmploymentType(value);
  if (type === "pj") return "PJ";
  if (type === "autonomo") return "Autônomo";
  return "CLT";
}

const WORKFORCE_STATUS_LABELS: Record<string, string> = {
  contratado: "Contratado",
  reserva: "Reserva",
  demitido: "Desligado",
};

function normalizeShiftProfile(value?: string | null): string {
  const normalized = normalizeShiftProfileKey(value || "");
  if (!normalized) return "flexivel";
  return normalized;
}

function normalizeStaffRoleValue(value?: string | null): string {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function dedupeStaffRoleOptions(
  options: Array<{ value: string; label: string }>,
): Array<{ value: string; label: string }> {
  const roleMap = new Map<string, string>();
  for (const option of options) {
    const normalizedValue = normalizeStaffRoleValue(option.value);
    if (!normalizedValue || roleMap.has(normalizedValue)) continue;
    roleMap.set(normalizedValue, option.label.trim() || toTitleCase(normalizedValue));
  }

  if (roleMap.size === 0) {
    roleMap.set("cuidador", "Cuidador");
  }

  return Array.from(roleMap.entries()).map(([value, label]) => ({ value, label }));
}

function toTitleCase(value: string): string {
  return value
    .split("_")
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function getShiftProfileLabel(
  value?: string | null,
  options: ShiftProfileOption[] = [],
): string {
  const normalized = normalizeShiftProfile(value);
  return options.find((option) => option.value === normalized)?.label ?? toTitleCase(normalized);
}

function describeShiftProfileRule(rule: ShiftProfileRule): string {
  if (!rule.enabled) {
    return "Sem regra fixa de duracao/descanso para este perfil.";
  }
  const parts: string[] = [];
  if (rule.exactShiftHours) {
    parts.push(`plantão de ${rule.exactShiftHours}h`);
  }
  if (rule.minRestHours) {
    parts.push(`descanso mínimo de ${rule.minRestHours}h`);
  }
  if (rule.allowedShiftTypes.length > 0) {
    parts.push(`tipos permitidos: ${rule.allowedShiftTypes.join(", ")}`);
  }
  if (parts.length === 0) return "Regra ativa para este perfil.";
  return `Regra ativa: ${parts.join(" | ")}.`;
}

function buildShiftProfileOptions(
  values: string[],
  rules: Record<string, ShiftProfileRule>,
): ShiftProfileOption[] {
  const uniqueValues = values
    .map((value) => normalizeShiftProfile(value))
    .filter((value, index, source) => value.length > 0 && source.indexOf(value) === index);
  const safeValues = uniqueValues.length > 0 ? uniqueValues : ["flexivel"];
  return safeValues.map((value) => ({
    value,
    label: getShiftProfileLabel(value),
    description: describeShiftProfileRule(
      getShiftProfileRule(value, { available: safeValues, scheduleConfigurable: [], rules }),
    ),
  }));
}

function getWorkScheduleSummary(raw?: string | null): string {
  const schedule = parseWorkSchedule(raw);
  const weeklyCount = WEEKDAY_ROWS.reduce((acc, day) => {
    const rule = schedule.weekly[day.key];
    if (!rule.enabled) return acc;
    return acc + (rule.slots.length || 0);
  }, 0);
  const oddCount = schedule.oddDays.enabled ? schedule.oddDays.slots.length : 0;
  const evenCount = schedule.evenDays.enabled ? schedule.evenDays.slots.length : 0;
  const blockedCount = schedule.blockedDates.length;
  const total = weeklyCount + oddCount + evenCount;
  if (total === 0 && blockedCount === 0) return "Sem agenda recorrente";
  if (blockedCount === 0) return `${total} faixa(s) de horário`;
  return `${total} faixa(s) de horário - ${blockedCount} exceção(ões)`;
}

function getStaffRoleLabel(
  role: string | null | undefined,
  options: Array<{ value: string; label: string }>,
): string {
  const normalized = normalizeStaffRoleValue(role);
  return options.find((option) => option.value === normalized)?.label
    ?? (role?.trim() || "—");
}

function getWorkforceStatus(member: StaffMember): string {
  return String((member as { workforceStatus?: string | null }).workforceStatus || "contratado");
}

function StaffKpiCard({
  title,
  value,
  sub,
  icon: Icon,
  color,
}: {
  title: string;
  value: number | string;
  sub: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  color: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4 backdrop-blur-sm">
      <div
        className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.07]"
        style={{ background: color }}
      />
      <div className="flex items-center gap-2.5">
        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl"
          style={{ background: `${color}16` }}
        >
          <Icon className="h-4 w-4" style={{ color }} />
        </div>
        <p className="min-w-0 truncate text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          {title}
        </p>
      </div>
      <p
        className="mt-3 text-2xl font-semibold leading-none tracking-tight text-foreground"
        style={{ fontFamily: "var(--font-display)" }}
      >
        {value}
      </p>
      <p className="mt-1.5 truncate text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

function StaffAvatar({ member, size = "md" }: { member: StaffMember; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-9 w-9 text-sm" : "h-11 w-11 text-base";
  if (member.photoUrl) {
    return (
      <img
        src={member.photoUrl}
        alt={member.name}
        className={cn(dim, "rounded-full object-cover border border-border shrink-0")}
      />
    );
  }
  return (
    <div
      className={cn(
        dim,
        "rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold shrink-0",
      )}
    >
      {member.name.charAt(0).toUpperCase()}
    </div>
  );
}

function StaffStatusBadge({ active }: { active: boolean }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-medium",
        active
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-border bg-muted text-muted-foreground",
      )}
    >
      {active ? "Ativo" : "Inativo"}
    </Badge>
  );
}

function StaffEmptyState({
  title,
  text,
  actionLabel,
  onAction,
}: {
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Users className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">{text}</p>
      {actionLabel && onAction ? (
        <Button className="mt-4 gap-2" onClick={onAction}>
          <Plus className="h-4 w-4" />
          {actionLabel}
        </Button>
      ) : null}
    </div>
  );
}

type StaffListFilter = "all" | "active" | "inactive" | "reserva" | "demitido" | "portal";

export default function Staff() {
  const { data: staff, isLoading, isError, refetch } = useStaff();
  const { data: environmentSettings } = useEnvironmentSettings();
  const { user } = useAuth();
  const canEditStaff = Boolean(user?.isSuperAdmin) || canEditRoute(
    user?.role,
    "/staff",
    environmentSettings?.roleRoutes,
    environmentSettings?.roleEditRoutes,
  );
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StaffListFilter>("all");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirmDialog();
  const rawStaffRoleOptions = environmentSettings?.availableStaffRoles
    ?? DEFAULT_ENVIRONMENT_SETTINGS.availableStaffRoles;
  const staffRoleOptions = useMemo(
    () => dedupeStaffRoleOptions(rawStaffRoleOptions),
    [rawStaffRoleOptions],
  );
  const configuredShiftProfiles = environmentSettings?.shiftProfiles
    ?? DEFAULT_ENVIRONMENT_SETTINGS.shiftProfiles;
  const shiftProfileOptions = buildShiftProfileOptions(
    configuredShiftProfiles.available,
    configuredShiftProfiles.rules,
  );

  const staffList = staff ?? [];

  const kpis = useMemo(() => {
    const active = staffList.filter((member) => member.active).length;
    const reserva = staffList.filter((member) => getWorkforceStatus(member) === "reserva").length;
    const portal = staffList.filter((member) => member.portalAccess).length;
    return {
      total: staffList.length,
      active,
      reserva,
      portal,
    };
  }, [staffList]);

  const filterOptions = useMemo(() => {
    const countBy = (predicate: (member: StaffMember) => boolean) =>
      staffList.filter(predicate).length;

    return [
      { value: "all" as const, label: "Todos", count: staffList.length },
      { value: "active" as const, label: "Ativos", count: countBy((member) => member.active !== false) },
      { value: "inactive" as const, label: "Inativos", count: countBy((member) => member.active === false) },
      {
        value: "reserva" as const,
        label: "Reserva",
        count: countBy((member) => getWorkforceStatus(member) === "reserva"),
      },
      {
        value: "demitido" as const,
        label: "Desligados",
        count: countBy((member) => getWorkforceStatus(member) === "demitido"),
      },
      {
        value: "portal" as const,
        label: "Portal",
        count: countBy((member) => !!member.portalAccess),
      },
    ];
  }, [staffList]);

  const filteredStaff = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();

    return staffList.filter((member) => {
      const roleLabel = getStaffRoleLabel(member.role, staffRoleOptions);
      const workforceStatus = getWorkforceStatus(member);
      const formation = String((member as { formation?: string | null }).formation || "");
      const matchesSearch =
        normalizedSearch.length === 0 ||
        [
          member.name,
          roleLabel,
          member.role,
          member.phone,
          member.cpf,
          member.cnpj,
          formation,
          employmentTypeLabel(member.employmentType),
          WORKFORCE_STATUS_LABELS[workforceStatus],
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(normalizedSearch);

      const matchesFilter =
        statusFilter === "all" ||
        (statusFilter === "active" && member.active) ||
        (statusFilter === "inactive" && !member.active) ||
        (statusFilter === "reserva" && workforceStatus === "reserva") ||
        (statusFilter === "demitido" && workforceStatus === "demitido") ||
        (statusFilter === "portal" && !!member.portalAccess);

      return matchesSearch && matchesFilter;
    });
  }, [staffList, search, statusFilter, staffRoleOptions]);

  const openCreate = () => {
    setEditingStaff(null);
    setIsDialogOpen(true);
  };

  const openEdit = (member: StaffMember) => {
    setEditingStaff(member);
    setIsDialogOpen(true);
  };

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/staff/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Erro ao excluir colaborador");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/staff"] });
      toast({ title: "Colaborador excluído" });
    },
    onError: () => toast({ variant: "destructive", title: "Erro ao excluir colaborador" }),
  });

  const askDelete = (member: StaffMember) => {
    confirm({
      title: "Excluir colaborador",
      description: `Excluir "${member.name}" da equipe? Esta ação não pode ser desfeita.`,
      confirmText: "Excluir",
      pendingText: "Excluindo...",
      variant: "destructive",
      onConfirm: () => deleteMutation.mutateAsync(member.id),
    });
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <Users className="h-3 w-3" />
              Gestão de pessoas
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Equipe
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Colaboradores da instituição, com jornada, vínculo e acesso ao portal.
            </p>
          </div>
          {canEditStaff ? (
            <Button onClick={openCreate} className="w-full shadow-lg shadow-primary/20 sm:w-auto">
              <Plus className="mr-2 h-4 w-4" /> Novo colaborador
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StaffKpiCard
          title="Total"
          value={kpis.total}
          sub="Colaboradores cadastrados"
          icon={Users}
          color="#1F6FEB"
        />
        <StaffKpiCard
          title="Ativos"
          value={kpis.active}
          sub="Disponíveis para escala"
          icon={UserCheck}
          color="#22C55E"
        />
        <StaffKpiCard
          title="Reserva"
          value={kpis.reserva}
          sub="Banco de reforço"
          icon={UserRound}
          color="#F59E0B"
        />
        <StaffKpiCard
          title="Portal"
          value={kpis.portal}
          sub="Com acesso liberado"
          icon={KeyRound}
          color="#22D3EE"
        />
      </div>

      <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground sm:h-5 sm:w-5" />
          <Input
            placeholder="Buscar por nome, cargo, telefone, documento ou formação..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="border-0 bg-transparent px-0 text-sm focus-visible:ring-0 sm:text-base"
          />
        </div>
        <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {filterOptions.map((option) => (
            <Button
              key={option.value}
              type="button"
              variant={statusFilter === option.value ? "default" : "outline"}
              size="sm"
              className="h-8 shrink-0 gap-2 rounded-lg px-3"
              onClick={() => setStatusFilter(option.value)}
            >
              <span>{option.label}</span>
              <span className="rounded-md bg-background/25 px-1.5 text-xs">{option.count}</span>
            </Button>
          ))}
        </div>
      </div>

      {isError ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-destructive/30 bg-destructive/5 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-foreground">Não foi possível carregar a equipe</p>
          <p className="mt-1 text-xs text-muted-foreground">Verifique a conexão e tente novamente.</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : isLoading ? (
        <>
          <div className="space-y-3 md:hidden">
            {Array.from({ length: 3 }).map((_, index) => (
              <div key={index} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-start gap-3">
                  <Skeleton className="h-11 w-11 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3" />
                    <Skeleton className="h-3 w-1/2" />
                    <Skeleton className="h-3 w-3/4" />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
            <div className="space-y-3 p-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          </div>
        </>
      ) : staffList.length === 0 ? (
        <StaffEmptyState
          title="Nenhum colaborador cadastrado"
          text="Cadastre a equipe para organizar escalas, plantões e acesso ao portal."
          actionLabel={canEditStaff ? "Cadastrar colaborador" : undefined}
          onAction={canEditStaff ? openCreate : undefined}
        />
      ) : filteredStaff.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-foreground">Nenhum resultado</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Ajuste a busca ou os filtros para encontrar o colaborador.
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
            }}
          >
            Limpar filtros
          </Button>
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filteredStaff.map((member) => {
              const employmentType = normalizeEmploymentType(member.employmentType);
              const workforceStatus = getWorkforceStatus(member);
              return (
                <div
                  key={member.id}
                  className="rounded-xl border border-border bg-card p-3 shadow-sm"
                >
                  <div className="flex items-start gap-3">
                    <StaffAvatar member={member} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-foreground">{member.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {getStaffRoleLabel(member.role, staffRoleOptions)}
                          </p>
                        </div>
                        <StaffStatusBadge active={!!member.active} />
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        <Badge variant="secondary" className="font-normal">
                          {WORKFORCE_STATUS_LABELS[workforceStatus] ?? "Contratado"}
                        </Badge>
                        <Badge variant="outline" className="font-normal">
                          {employmentTypeLabel(employmentType)}
                        </Badge>
                        {member.portalAccess ? (
                          <Badge className="bg-cyan-100 text-cyan-900 hover:bg-cyan-100">Portal</Badge>
                        ) : null}
                      </div>
                      <div className="mt-3 space-y-1.5 text-xs text-muted-foreground">
                        <div className="flex items-center gap-1.5">
                          <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                          <span>{getWorkScheduleSummary(member.workSchedule)}</span>
                        </div>
                        {member.phone ? <p>{maskPhoneBR(member.phone)}</p> : null}
                      </div>
                      {canEditStaff ? (
                        <div className="mt-3 flex items-center gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            onClick={() => openEdit(member)}
                            data-testid={`button-edit-staff-${member.id}`}
                          >
                            Editar
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                            aria-label={`Excluir ${member.name}`}
                            disabled={deleteMutation.isPending}
                            onClick={() => askDelete(member)}
                            data-testid={`button-delete-staff-${member.id}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>Colaborador</TableHead>
                    <TableHead>Cargo e jornada</TableHead>
                    <TableHead>Vínculo</TableHead>
                    <TableHead>Situação</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStaff.map((member) => {
                    const employmentType = normalizeEmploymentType(member.employmentType);
                    const workforceStatus = getWorkforceStatus(member);
                    return (
                      <TableRow key={member.id} className="hover:bg-muted/40 transition-colors">
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <StaffAvatar member={member} size="sm" />
                            <div className="min-w-0">
                              <div className="font-medium text-foreground">{member.name}</div>
                              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                                {member.phone ? <span>{maskPhoneBR(member.phone)}</span> : null}
                                {member.portalAccess ? (
                                  <span className="font-medium text-primary">Portal ativo</span>
                                ) : null}
                              </div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">
                            {getStaffRoleLabel(member.role, staffRoleOptions)}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            {getWorkScheduleSummary(member.workSchedule)}
                          </div>
                        </TableCell>
                        <TableCell>{employmentTypeLabel(employmentType)}</TableCell>
                        <TableCell>
                          <Badge variant="secondary" className="font-normal">
                            {WORKFORCE_STATUS_LABELS[workforceStatus] ?? "Contratado"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <StaffStatusBadge active={!!member.active} />
                        </TableCell>
                        <TableCell className="text-right">
                          {canEditStaff ? (
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => openEdit(member)}
                                data-testid={`button-edit-staff-${member.id}`}
                              >
                                Editar
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                                aria-label={`Excluir ${member.name}`}
                                disabled={deleteMutation.isPending}
                                onClick={() => askDelete(member)}
                                data-testid={`button-delete-staff-${member.id}`}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}

      <StaffDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        staff={editingStaff}
        staffRoleOptions={staffRoleOptions}
        shiftProfileOptions={shiftProfileOptions}
        scheduleConfigurableProfiles={configuredShiftProfiles.scheduleConfigurable}
        shiftProfileRules={configuredShiftProfiles.rules}
      />
      {confirmDialog}
    </div>
  );
}

function StaffDialog({
  open,
  onOpenChange,
  staff,
  staffRoleOptions,
  shiftProfileOptions,
  scheduleConfigurableProfiles,
  shiftProfileRules,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
  staffRoleOptions: Array<{ value: string; label: string }>;
  shiftProfileOptions: ShiftProfileOption[];
  scheduleConfigurableProfiles: string[];
  shiftProfileRules: Record<string, ShiftProfileRule>;
}) {
  const createMutation = useCreateStaff();
  const updateMutation = useUpdateStaff();
  const { toast } = useToast();
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const [isLookingUpCep, setIsLookingUpCep] = useState(false);
  const [portalPassword, setPortalPassword] = useState("");
  const [showPortalPassword, setShowPortalPassword] = useState(false);
  const [workSchedule, setWorkSchedule] = useState<WorkScheduleConfig>(createEmptyWorkSchedule());
  const [documentTitle, setDocumentTitle] = useState("Contrato");
  const [isUploadingDocument, setIsUploadingDocument] = useState(false);
  const initializedFormKeyRef = useRef<string | null>(null);
  const queryClient = useQueryClient();

  type StaffDocumentItem = {
    id: number;
    title: string;
    category?: string | null;
    fileName: string;
    fileType?: string | null;
    fileSize?: number | null;
    fileData: string;
    createdAt?: string | null;
  };

  const staffDocumentsQuery = useQuery<StaffDocumentItem[]>({
    queryKey: ["/api/staff", staff?.id, "documents"],
    enabled: open && !!staff?.id,
    queryFn: async () => {
      const res = await fetch(`/api/staff/${staff!.id}/documents`, { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar documentos.");
      return res.json();
    },
  });

  const uploadStaffDocument = useMutation({
    mutationFn: async (payload: {
      title: string;
      fileName: string;
      fileType?: string | null;
      fileSize?: number | null;
      fileData: string;
    }) => {
      const res = await fetch(`/api/staff/${staff!.id}/documents`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: payload.title,
          category: "contrato",
          fileName: payload.fileName,
          fileType: payload.fileType ?? null,
          fileSize: payload.fileSize ?? null,
          fileData: payload.fileData,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Erro ao enviar documento.");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/staff", staff?.id, "documents"] });
      toast({ title: "Documento anexado" });
      setDocumentTitle("Contrato");
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const deleteStaffDocument = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/staff-documents/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok && res.status !== 204) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Erro ao excluir documento.");
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/staff", staff?.id, "documents"] });
      toast({ title: "Documento removido" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  async function handleStaffDocumentFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !staff?.id) return;
    if (file.size > 15 * 1024 * 1024) {
      toast({ variant: "destructive", title: "Arquivo maior que 15MB." });
      return;
    }
    setIsUploadingDocument(true);
    try {
      const fileData = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = typeof reader.result === "string" ? reader.result : "";
          if (!result.startsWith("data:")) reject(new Error("Arquivo inválido."));
          else resolve(result);
        };
        reader.onerror = () => reject(new Error("Não foi possível ler o arquivo."));
        reader.readAsDataURL(file);
      });
      await uploadStaffDocument.mutateAsync({
        title: documentTitle.trim() || "Contrato",
        fileName: file.name,
        fileType: file.type || null,
        fileSize: file.size,
        fileData,
      });
    } catch (error) {
      toast({
        variant: "destructive",
        title: error instanceof Error ? error.message : "Erro ao anexar documento.",
      });
    } finally {
      setIsUploadingDocument(false);
    }
  }
  const normalizedScheduleConfigurableProfiles = useMemo(
    () => new Set(scheduleConfigurableProfiles.map((profile) => normalizeShiftProfile(profile))),
    [scheduleConfigurableProfiles],
  );
  const fallbackShiftProfile = shiftProfileOptions[0]?.value ?? "flexivel";
  const fallbackStaffRole = staffRoleOptions[0]?.value ?? "cuidador";

  type StaffDialogFormInput = StaffFormInput & { portalPassword?: string };

  const defaultValues: StaffDialogFormInput = {
    name: "",
    role: fallbackStaffRole,
    shift: fallbackShiftProfile,
    employmentType: "clt",
    cpf: "",
    cnpj: "",
    shiftValue: 0,
    bonusValue: 0,
    bonusNotes: "",
    bankName: "",
    bankAgency: "",
    bankAccount: "",
    pixKey: "",
    phone: "",
    cep: "",
    address: "",
    email: "",
    portalAccess: false,
    portalUsername: "",
    portalUserId: null,
    active: true,
    photoUrl: "",
    workSchedule: "",
    portalPassword: "",
    workforceStatus: "contratado",
    formation: "",
    uniformSize: "",
  };

  const form = useForm<StaffDialogFormInput>({
    resolver: zodResolver(staffFormSchema),
    defaultValues,
  });

  const employmentType = normalizeEmploymentType(form.watch("employmentType"));
  const selectedRole = normalizeStaffRoleValue(form.watch("role"));
  const effectiveStaffRoleOptions = useMemo(() => {
    const withFormSelection = staffRoleOptions.some((option) => option.value === selectedRole)
      ? staffRoleOptions
      : selectedRole
        ? [...staffRoleOptions, { value: selectedRole, label: toTitleCase(selectedRole) }]
        : staffRoleOptions;

    if (!staff) return withFormSelection;
    const staffRole = normalizeStaffRoleValue(staff.role);
    if (!staffRole) return withFormSelection;
    if (withFormSelection.some((option) => option.value === staffRole)) return withFormSelection;
    return dedupeStaffRoleOptions([
      ...withFormSelection,
      { value: staffRole, label: toTitleCase(staffRole) },
    ]);
  }, [selectedRole, staffRoleOptions, staff]);
  const selectedShiftProfile = normalizeShiftProfile(form.watch("shift"));
  const effectiveShiftProfileOptions = useMemo(() => {
    return shiftProfileOptions.some((option) => option.value === selectedShiftProfile)
      ? shiftProfileOptions
      : [
          ...shiftProfileOptions,
          {
            value: selectedShiftProfile,
            label: getShiftProfileLabel(selectedShiftProfile, shiftProfileOptions),
            description: describeShiftProfileRule(
              getShiftProfileRule(selectedShiftProfile, {
                available: shiftProfileOptions.map((option) => option.value),
                scheduleConfigurable: [],
                rules: shiftProfileRules,
              }),
            ),
          },
        ];
  }, [selectedShiftProfile, shiftProfileOptions, shiftProfileRules]);
  const canConfigureRecurringSchedule = normalizedScheduleConfigurableProfiles.has(selectedShiftProfile);
  const selectedShiftOption = effectiveShiftProfileOptions.find((option) => option.value === selectedShiftProfile);
  const selectedShiftRule = useMemo(
    () =>
      getShiftProfileRule(selectedShiftProfile, {
        available: effectiveShiftProfileOptions.map((option) => option.value),
        scheduleConfigurable: [],
        rules: shiftProfileRules,
      }),
    [selectedShiftProfile, effectiveShiftProfileOptions, shiftProfileRules],
  );
  const canChooseProfileCycleStart =
    selectedShiftRule.enabled
    && selectedShiftRule.allowedShiftTypes.includes("12h_manha")
    && selectedShiftRule.allowedShiftTypes.includes("12h_noite");
  const selectedShiftDurationHours = getRuleDurationHours(selectedShiftRule);
  const defaultScheduleSlot = useMemo(
    () => getDefaultSlotForRule(selectedShiftRule, workSchedule.profileCycleStart),
    [selectedShiftRule, workSchedule.profileCycleStart],
  );
  const portalAccessEnabled = !!form.watch("portalAccess");
  const hasParityBasedSchedule = workSchedule.oddDays.enabled || workSchedule.evenDays.enabled;
  const photoPreview = form.watch("photoUrl");

  useEffect(() => {
    if (canChooseProfileCycleStart) return;
    if (!workSchedule.profileCycleStart) return;
    setWorkSchedule((current) => ({
      ...current,
      profileCycleStart: null,
    }));
  }, [canChooseProfileCycleStart, workSchedule.profileCycleStart]);

  useEffect(() => {
    if (portalAccessEnabled) return;
    if (portalPassword.length === 0) return;
    setPortalPassword("");
  }, [portalAccessEnabled, portalPassword.length]);

  useEffect(() => {
    if (!open) {
      initializedFormKeyRef.current = null;
      return;
    }

    const formKey = staff ? `edit:${staff.id}` : "create";
    if (initializedFormKeyRef.current === formKey) return;
    initializedFormKeyRef.current = formKey;

    if (staff) {
      const normalizedStaffRole = normalizeStaffRoleValue(staff.role);
      const safeStaffRole = staffRoleOptions.some((option) => option.value === normalizedStaffRole)
        ? normalizedStaffRole
        : (normalizedStaffRole || fallbackStaffRole);
      const normalizedStaffShift = normalizeShiftProfile(staff.shift);
      const safeShiftProfile = shiftProfileOptions.some((option) => option.value === normalizedStaffShift)
        ? normalizedStaffShift
        : fallbackShiftProfile;
      form.reset({
        ...defaultValues,
        ...staff,
        role: safeStaffRole,
        shift: safeShiftProfile,
        employmentType: normalizeEmploymentType(staff.employmentType),
        cpf: maskCpf(staff.cpf ?? ""),
        cnpj: maskCnpj(staff.cnpj ?? ""),
        shiftValue: Number.isFinite(Number(staff.shiftValue ?? 0)) ? Number(staff.shiftValue ?? 0) : 0,
        bonusValue: Number.isFinite(Number(staff.bonusValue ?? 0)) ? Number(staff.bonusValue ?? 0) : 0,
        bonusNotes: staff.bonusNotes ?? "",
        bankName: staff.bankName ?? "",
        bankAgency: staff.bankAgency ?? "",
        bankAccount: staff.bankAccount ?? "",
        pixKey: staff.pixKey ?? "",
        phone: maskPhoneBR(staff.phone ?? ""),
        cep: maskCep(staff.cep ?? ""),
        address: staff.address ?? "",
        photoUrl: staff.photoUrl ?? "",
        portalAccess: !!staff.portalAccess,
        portalUsername: staff.portalUsername ?? "",
      });
      setPortalPassword("");
      setShowPortalPassword(false);
      setWorkSchedule(parseWorkSchedule(staff.workSchedule));
      return;
    }

    form.reset(defaultValues);
    setPortalPassword("");
    setShowPortalPassword(false);
    setWorkSchedule(createEmptyWorkSchedule());
  }, [
    open,
    staff,
    defaultValues,
    fallbackShiftProfile,
    fallbackStaffRole,
    shiftProfileOptions,
    staffRoleOptions,
    form,
  ]);

  async function handleLookupCep() {
    const currentCep = form.getValues("cep");
    if (digitsOnly(currentCep || "").length !== 8) {
      form.setError("cep", { type: "manual", message: "Informe um CEP válido." });
      return;
    }

    setIsLookingUpCep(true);
    try {
      const address = await fetchAddressByCep(currentCep || "");
      form.setValue("cep", address.cep, { shouldDirty: true, shouldValidate: true });
      form.setValue("address", formatCepAddressLine(address), { shouldDirty: true, shouldValidate: true });
      toast({ title: "Endereço preenchido pelo CEP." });
    } catch (error) {
      toast({
        variant: "destructive",
        title: error instanceof Error ? error.message : "Não foi possível buscar o CEP.",
      });
    } finally {
      setIsLookingUpCep(false);
    }
  }

  async function handlePhotoSelection(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsProcessingPhoto(true);
    try {
      const dataUrl = await imageFileToDataUrl(file);
      form.setValue("photoUrl", dataUrl, { shouldDirty: true, shouldValidate: true });
    } catch (error) {
      toast({
        variant: "destructive",
        title: error instanceof Error ? error.message : "Falha ao carregar foto.",
      });
    } finally {
      setIsProcessingPhoto(false);
      event.target.value = "";
    }
  }

  function updateWeeklyRule(day: WeekdayKey, updater: (current: WorkScheduleRule) => WorkScheduleRule) {
    setWorkSchedule((currentSchedule) => ({
      ...currentSchedule,
      weekly: {
        ...currentSchedule.weekly,
        [day]: updater(currentSchedule.weekly[day]),
      },
    }));
  }

  function updateParityRule(
    key: "oddDays" | "evenDays",
    updater: (current: WorkScheduleRule) => WorkScheduleRule,
  ) {
    setWorkSchedule((currentSchedule) => {
      const nextRule = updater(currentSchedule[key]);
      const nextSchedule: WorkScheduleConfig = {
        ...currentSchedule,
        [key]: nextRule,
      };
      if (nextRule.enabled) {
        nextSchedule.weekly = createEmptyWeeklySchedule();
      }
      return nextSchedule;
    });
  }

  function onSubmit(data: StaffFormInput) {
    const selectedEmploymentType = normalizeEmploymentType(data.employmentType);
    const selectedRoleKey = normalizeStaffRoleValue(data.role);
    const selectedProfile = normalizeShiftProfile(data.shift);
    const shiftValueNumber = Number(data.shiftValue ?? 0);
    const bonusValueNumber = Number(data.bonusValue ?? 0);
    const scheduleAllowedForProfile = normalizedScheduleConfigurableProfiles.has(selectedProfile);
    const cpfDigits = digitsOnly(data.cpf || "");
    const cnpjDigits = digitsOnly(data.cnpj || "");
    const cepDigits = digitsOnly(data.cep || "");

    if (requiresCpf(selectedEmploymentType) && cpfDigits.length !== 11) {
      form.setError("cpf", {
        type: "manual",
        message: selectedEmploymentType === "autonomo"
          ? "CPF inválido para colaborador autônomo."
          : "CPF inválido para colaborador CLT.",
      });
      return;
    }
    if (selectedEmploymentType === "pj" && cnpjDigits.length !== 14) {
      form.setError("cnpj", { type: "manual", message: "CNPJ inválido para colaborador PJ." });
      return;
    }
    if (cepDigits && cepDigits.length !== 8) {
      form.setError("cep", { type: "manual", message: "CEP deve ter 8 dígitos." });
      return;
    }
    if (!selectedRoleKey) {
      form.setError("role", { type: "manual", message: "Selecione um cargo válido." });
      return;
    }
    if (!Number.isFinite(shiftValueNumber) || shiftValueNumber < 0) {
      form.setError("shiftValue", { type: "manual", message: "Valor do plantão inválido." });
      return;
    }
    if (!Number.isFinite(bonusValueNumber) || bonusValueNumber < 0) {
      form.setError("bonusValue", { type: "manual", message: "Valor de bonificação inválido." });
      return;
    }

    if (scheduleAllowedForProfile) {
      const weeklyRuleInvalid = WEEKDAY_ROWS.some((day) => !validateRule(workSchedule.weekly[day.key], selectedShiftDurationHours));
      const oddRuleInvalid = !validateRule(workSchedule.oddDays, selectedShiftDurationHours);
      const evenRuleInvalid = !validateRule(workSchedule.evenDays, selectedShiftDurationHours);
      if (weeklyRuleInvalid || oddRuleInvalid || evenRuleInvalid) {
        toast({
          variant: "destructive",
          title: "Agenda inválida. Revise horários com início/fim corretos.",
        });
        return;
      }
    }

    const normalizedWorkSchedule: WorkScheduleConfig = scheduleAllowedForProfile
      ? { ...workSchedule }
      : {
          ...createEmptyWorkSchedule(),
          blockedDates: [...workSchedule.blockedDates],
          profileCycleStart: workSchedule.profileCycleStart,
        };
    if (!canChooseProfileCycleStart) {
      normalizedWorkSchedule.profileCycleStart = null;
    } else if (!normalizedWorkSchedule.profileCycleStart) {
      normalizedWorkSchedule.profileCycleStart = "12h_manha";
    }
    const shouldPersistWorkSchedule =
      hasAnyWorkSchedule(normalizedWorkSchedule)
      || hasWorkScheduleMetadata(normalizedWorkSchedule);

    const normalizedPortalUsername = (data.portalUsername ?? "").trim().toLowerCase();
    const normalizedPortalPassword = portalPassword.trim();
    const shouldEnablePortalAccess = !!data.portalAccess;

    if (shouldEnablePortalAccess && normalizedPortalUsername.length < 3) {
      form.setError("portalUsername", { type: "manual", message: "Informe um usuario com pelo menos 3 caracteres." });
      return;
    }
    if (shouldEnablePortalAccess && !staff?.portalUserId && !normalizedPortalPassword) {
      toast({
        variant: "destructive",
        title: "Senha obrigatoria para criar acesso ao portal.",
      });
      return;
    }

    const payload: StaffFormInput & { portalPassword?: string } = {
      ...data,
      name: data.name.trim(),
      role: selectedRoleKey,
      shift: selectedProfile,
      employmentType: selectedEmploymentType,
      workforceStatus: data.workforceStatus || "contratado",
      formation: data.formation?.trim() || null,
      uniformSize: data.uniformSize?.trim() || null,
      cpf: requiresCpf(selectedEmploymentType) ? (data.cpf?.trim() || null) : null,
      cnpj: selectedEmploymentType === "pj" ? (data.cnpj?.trim() || null) : null,
      shiftValue: Math.round((shiftValueNumber + Number.EPSILON) * 100) / 100,
      bonusValue: Math.round((bonusValueNumber + Number.EPSILON) * 100) / 100,
      bonusNotes: data.bonusNotes?.trim() || null,
      bankName: data.bankName?.trim() || null,
      bankAgency: data.bankAgency?.trim() || null,
      bankAccount: data.bankAccount?.trim() || null,
      pixKey: data.pixKey?.trim() || null,
      phone: data.phone?.trim() || null,
      cep: data.cep?.trim() || null,
      address: data.address?.trim() || null,
      email: data.email?.trim() || null,
      portalAccess: shouldEnablePortalAccess,
      portalUsername: shouldEnablePortalAccess ? normalizedPortalUsername : null,
      portalUserId: shouldEnablePortalAccess ? (data.portalUserId ?? null) : null,
      portalPassword: shouldEnablePortalAccess && normalizedPortalPassword
        ? normalizedPortalPassword
        : undefined,
      photoUrl: data.photoUrl?.trim() || null,
      workSchedule:
        shouldPersistWorkSchedule
          ? JSON.stringify(normalizedWorkSchedule)
          : null,
    };

    if (staff) {
      updateMutation.mutate(
        { id: staff.id, ...payload },
        {
          onSuccess: () => onOpenChange(false),
        },
      );
    } else {
      createMutation.mutate(payload, {
        onSuccess: () => onOpenChange(false),
      });
    }
  }

  const isSaving = createMutation.isPending || updateMutation.isPending || isProcessingPhoto;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] max-w-4xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 border-b border-border px-6 py-4">
          <DialogTitle>{staff ? "Editar colaborador" : "Novo colaborador"}</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Organize dados pessoais, jornada, vínculo e acesso ao portal em seções.
          </p>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="flex min-h-0 flex-1 flex-col">
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            <Accordion
              type="multiple"
              defaultValue={["basic"]}
              className="overflow-hidden rounded-xl border border-border bg-card"
            >
              <AccordionItem value="basic" className="border-b border-border">
                <AccordionTrigger className="px-4 py-3 hover:no-underline">
                  <div className="text-left">
                    <p className="text-sm font-semibold text-foreground">Dados básicos do colaborador</p>
                    <p className="text-xs text-muted-foreground">
                      Foto, contato, endereço e perfil de jornada.
                    </p>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4">
            <div className="rounded-xl border border-border p-4 space-y-3">
              <p className="text-sm font-medium text-foreground">Foto do profissional</p>
              <div className="flex items-center gap-4">
                <div className="h-20 w-20 rounded-xl border border-border overflow-hidden bg-muted flex items-center justify-center">
                  {photoPreview ? (
                    <img src={photoPreview} alt="Foto do profissional" className="h-full w-full object-cover" />
                  ) : (
                    <UserCheck className="h-8 w-8 text-muted-foreground" />
                  )}
                </div>
                <div className="space-y-2">
                  <Input type="file" accept="image/*" onChange={handlePhotoSelection} />
                  <div className="flex items-center gap-2">
                    {photoPreview && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => form.setValue("photoUrl", "", { shouldDirty: true, shouldValidate: true })}
                      >
                        Remover foto
                      </Button>
                    )}
                    {isProcessingPhoto && (
                      <span className="text-xs text-muted-foreground">Processando imagem...</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Nome completo *</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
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
                    <FormLabel>Telefone</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        maxLength={15}
                        value={field.value ?? ""}
                        onChange={(e) => field.onChange(maskPhoneBR(e.target.value))}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="cep"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>CEP</FormLabel>
                    <FormControl>
                      <div className="flex gap-2">
                        <Input
                          {...field}
                          maxLength={9}
                          value={field.value ?? ""}
                          onChange={(e) => field.onChange(maskCep(e.target.value))}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          disabled={isLookingUpCep}
                          onClick={handleLookupCep}
                        >
                          Buscar
                        </Button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="address"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Endereço</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value ?? ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Cargo *</FormLabel>
                    <Select
                      onValueChange={(value) => field.onChange(normalizeStaffRoleValue(value))}
                      value={normalizeStaffRoleValue(field.value) || fallbackStaffRole}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione o cargo" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {effectiveStaffRoleOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="shift"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Perfil de jornada *</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={normalizeShiftProfile(field.value) || fallbackShiftProfile}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Selecione o perfil" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {effectiveShiftProfileOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">
                      {selectedShiftOption?.description}
                    </p>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {canChooseProfileCycleStart && (
              <div className="rounded-xl border border-border p-4">
                <p className="text-sm font-medium text-foreground">Inicio do ciclo no gerador mensal</p>
                <p className="text-xs text-muted-foreground mt-1">
                  Define se a primeira escala gerada no mês começa em plantão diurno ou noturno.
                </p>
                <div className="mt-3">
                  <Select
                    value={workSchedule.profileCycleStart ?? "12h_manha"}
                    onValueChange={(value: "12h_manha" | "12h_noite") =>
                      setWorkSchedule((current) => ({
                        ...current,
                        profileCycleStart: value,
                      }))}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="12h_manha">Inicia no plantão diurno</SelectItem>
                      <SelectItem value="12h_noite">Inicia no plantão noturno</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            )}

                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="schedule" className="border-b-0">
                <AccordionTrigger className="px-4 py-3 hover:no-underline">
                  <div className="text-left">
                    <p className="text-sm font-semibold text-foreground">Agenda recorrente de trabalho</p>
                    <p className="text-xs text-muted-foreground">
                      Configure horários por dia da semana e regras de dias pares/impares.
                    </p>
                    {selectedShiftDurationHours ? (
                      <p className="mt-1 text-xs text-muted-foreground">
                        Ao alterar início ou fim, o outro horário será recalculado para {selectedShiftDurationHours}h.
                      </p>
                    ) : null}
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4">
            {canConfigureRecurringSchedule ? (
              <div className="rounded-xl border border-border p-4 space-y-4">
              {hasParityBasedSchedule && (
                <p className="text-xs text-amber-700">
                  Dias pares/impares ativos: a grade por dia da semana fica desconsiderada.
                </p>
              )}

              <div className="space-y-3">
                {WEEKDAY_ROWS.map((day) => {
                  const dayRule = workSchedule.weekly[day.key];
                  return (
                    <div key={day.key} className="rounded-lg border border-border p-3">
                      <div className="flex items-center justify-between gap-3">
                        <p className="text-sm font-medium">{day.label}</p>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={hasParityBasedSchedule}
                            onClick={() =>
                              updateWeeklyRule(day.key, (rule) => ({
                                ...rule,
                                slots: [...rule.slots, { ...defaultScheduleSlot }],
                                enabled: true,
                              }))
                            }
                          >
                            <Plus className="h-3.5 w-3.5 mr-1" />
                            Faixa
                          </Button>
                          <Switch
                            checked={dayRule.enabled}
                            disabled={hasParityBasedSchedule}
                            onCheckedChange={(checked) =>
                              updateWeeklyRule(day.key, (rule) => ({
                                ...rule,
                                enabled: checked,
                                slots: checked && rule.slots.length === 0
                                  ? [{ ...defaultScheduleSlot }]
                                  : rule.slots,
                              }))
                            }
                          />
                        </div>
                      </div>

                      {dayRule.enabled && (
                        <div className="mt-3 space-y-2">
                          {dayRule.slots.map((slot, slotIndex) => (
                            <div key={`${day.key}-${slotIndex}`} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                              <Input
                                type="time"
                                value={slot.start}
                                disabled={hasParityBasedSchedule}
                                onChange={(event) =>
                                  updateWeeklyRule(day.key, (rule) => ({
                                    ...rule,
                                    slots: rule.slots.map((item, index) =>
                                      index === slotIndex
                                        ? updateSlotStartForRule(item, event.target.value, selectedShiftRule)
                                        : item,
                                    ),
                                  }))
                                }
                              />
                              <Input
                                type="time"
                                value={slot.end}
                                disabled={hasParityBasedSchedule}
                                onChange={(event) =>
                                  updateWeeklyRule(day.key, (rule) => ({
                                    ...rule,
                                    slots: rule.slots.map((item, index) =>
                                      index === slotIndex
                                        ? updateSlotEndForRule(item, event.target.value, selectedShiftRule)
                                        : item,
                                    ),
                                  }))
                                }
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground hover:text-destructive"
                                onClick={() =>
                                  updateWeeklyRule(day.key, (rule) => ({
                                    ...rule,
                                    slots: rule.slots.filter((_, index) => index !== slotIndex),
                                  }))
                                }
                                disabled={hasParityBasedSchedule || dayRule.slots.length === 1}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {([
                { key: "oddDays", label: "Dias ímpares do mês" },
                { key: "evenDays", label: "Dias pares do mês" },
              ] as Array<{ key: "oddDays" | "evenDays"; label: string }>).map((item) => {
                const rule = workSchedule[item.key];
                return (
                  <div key={item.key} className="rounded-lg border border-border p-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="text-sm font-medium">{item.label}</p>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            updateParityRule(item.key, (currentRule) => ({
                              ...currentRule,
                              slots: [...currentRule.slots, { ...defaultScheduleSlot }],
                              enabled: true,
                            }))
                          }
                        >
                          <Plus className="h-3.5 w-3.5 mr-1" />
                          Faixa
                        </Button>
                        <Switch
                          checked={rule.enabled}
                          onCheckedChange={(checked) =>
                            updateParityRule(item.key, (currentRule) => ({
                              ...currentRule,
                              enabled: checked,
                              slots: checked && currentRule.slots.length === 0
                                ? [{ ...defaultScheduleSlot }]
                                : currentRule.slots,
                            }))
                          }
                        />
                      </div>
                    </div>

                    {rule.enabled && (
                      <div className="mt-3 space-y-2">
                        {rule.slots.map((slot, slotIndex) => (
                          <div key={`${item.key}-${slotIndex}`} className="grid grid-cols-[1fr_1fr_auto] gap-2">
                            <Input
                              type="time"
                              value={slot.start}
                              onChange={(event) =>
                                updateParityRule(item.key, (currentRule) => ({
                                  ...currentRule,
                                  slots: currentRule.slots.map((currentSlot, index) =>
                                    index === slotIndex
                                      ? updateSlotStartForRule(currentSlot, event.target.value, selectedShiftRule)
                                      : currentSlot,
                                  ),
                                }))
                              }
                            />
                            <Input
                              type="time"
                              value={slot.end}
                              onChange={(event) =>
                                updateParityRule(item.key, (currentRule) => ({
                                  ...currentRule,
                                  slots: currentRule.slots.map((currentSlot, index) =>
                                    index === slotIndex
                                      ? updateSlotEndForRule(currentSlot, event.target.value, selectedShiftRule)
                                      : currentSlot,
                                  ),
                                }))
                              }
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="text-muted-foreground hover:text-destructive"
                              onClick={() =>
                                updateParityRule(item.key, (currentRule) => ({
                                  ...currentRule,
                                  slots: currentRule.slots.filter((_, index) => index !== slotIndex),
                                }))
                              }
                              disabled={rule.slots.length === 1}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
                Agenda recorrente desativada para o perfil{" "}
                <strong>{getShiftProfileLabel(selectedShiftProfile, effectiveShiftProfileOptions)}</strong>.
                Ative a opcao de agenda recorrente na Configuracao de Ambiente quando necessario.
              </div>
            )}
                </AccordionContent>
              </AccordionItem>
            </Accordion>

            <Accordion
              type="multiple"
              defaultValue={[]}
              className="rounded-xl border border-border bg-card overflow-hidden"
            >
              <AccordionItem value="contract" className="border-b border-border">
                <AccordionTrigger className="px-4 py-3 hover:no-underline">
                  <div className="text-left">
                    <p className="text-sm font-semibold text-foreground">Dados contratuais</p>
                    <p className="text-xs text-muted-foreground">
                      Regime, documentos, valor do plantão, e-mail e status do colaborador.
                    </p>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4">
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-4">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="md:col-span-2">
                        <FormField
                          control={form.control}
                          name="active"
                          render={({ field }) => (
                            <FormItem className="rounded-xl border border-border bg-background px-4 py-3">
                              <div className="flex items-center justify-between gap-3">
                                <div>
                                  <FormLabel className="m-0 text-sm font-medium">Colaborador ativo</FormLabel>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    Colaboradores inativos não aparecem para novos plantões.
                                  </p>
                                </div>
                                <FormControl>
                                  <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                                </FormControl>
                              </div>
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                      <FormField
                        control={form.control}
                        name="workforceStatus"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Situação</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || "contratado"}>
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="contratado">Contratado (ativo)</SelectItem>
                                <SelectItem value="reserva">Reserva</SelectItem>
                                <SelectItem value="demitido">Desligado</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="formation"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Formação</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="Ex.: Técnico de enfermagem" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      <FormField
                        control={form.control}
                        name="uniformSize"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Tamanho do fardamento</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="P / M / G / GG" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <FormField
                        control={form.control}
                        name="employmentType"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Regime *</FormLabel>
                            <Select onValueChange={field.onChange} value={normalizeEmploymentType(field.value)}>
                              <FormControl>
                                <SelectTrigger>
                                  <SelectValue />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="clt">CLT</SelectItem>
                                <SelectItem value="pj">PJ</SelectItem>
                                <SelectItem value="autonomo">Autônomo</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="cpf"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>CPF {requiresCpf(employmentType) ? "*" : ""}</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                maxLength={14}
                                value={field.value ?? ""}
                                onChange={(e) => field.onChange(maskCpf(e.target.value))}
                                placeholder="000.000.000-00"
                                disabled={!requiresCpf(employmentType)}
                                className={!requiresCpf(employmentType) ? "bg-muted/60" : ""}
                              />
                            </FormControl>
                            {!requiresCpf(employmentType) ? (
                              <p className="text-xs text-muted-foreground">Disponível quando o regime for CLT ou Autônomo.</p>
                            ) : employmentType === "autonomo" ? (
                              <p className="text-xs text-muted-foreground">Autônomo exige apenas CPF.</p>
                            ) : null}
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="cnpj"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>CNPJ {employmentType === "pj" ? "*" : ""}</FormLabel>
                            <FormControl>
                              <Input
                                {...field}
                                maxLength={18}
                                value={field.value ?? ""}
                                onChange={(e) => field.onChange(maskCnpj(e.target.value))}
                                placeholder="00.000.000/0000-00"
                                disabled={employmentType !== "pj"}
                                className={employmentType !== "pj" ? "bg-muted/60" : ""}
                              />
                            </FormControl>
                            {employmentType !== "pj" ? (
                              <p className="text-xs text-muted-foreground">Disponivel quando o regime for PJ.</p>
                            ) : null}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="shiftValue"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Valor do plantão (R$)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                value={typeof field.value === "number" ? field.value : Number(field.value ?? 0)}
                                onChange={(event) => {
                                  const nextValue = event.target.value;
                                  field.onChange(nextValue === "" ? 0 : Number(nextValue));
                                }}
                                placeholder="0,00"
                              />
                            </FormControl>
                            <p className="text-xs text-muted-foreground">
                              Base usada para gerar contas a pagar automaticas da escala mensal.
                            </p>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="email"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>E-mail</FormLabel>
                            <FormControl>
                              <Input type="email" {...field} value={field.value ?? ""} />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                      <FormField
                        control={form.control}
                        name="bankName"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Banco</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="Ex: Banco do Brasil" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="bankAgency"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Agencia</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="Ex: 1234" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="bankAccount"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Conta corrente</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="Ex: 12345-6" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="pixKey"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Chave Pix</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="CPF, e-mail, telefone ou chave" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="bonusValue"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Bonificacao (R$)</FormLabel>
                            <FormControl>
                              <Input
                                type="number"
                                min={0}
                                step="0.01"
                                value={typeof field.value === "number" ? field.value : Number(field.value ?? 0)}
                                onChange={(event) => {
                                  const nextValue = event.target.value;
                                  field.onChange(nextValue === "" ? 0 : Number(nextValue));
                                }}
                                placeholder="0,00"
                              />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="bonusNotes"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Observação da bonificação</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value ?? ""} placeholder="Ex: adicional fixo, meta, plantão especial" />
                            </FormControl>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                  </div>
                </AccordionContent>
              </AccordionItem>

              {staff?.id ? (
                <AccordionItem value="documents" className="border-b border-border">
                  <AccordionTrigger className="px-4 py-3 hover:no-underline">
                    <div className="text-left">
                      <p className="text-sm font-semibold text-foreground">Documentos / contrato</p>
                      <p className="text-xs text-muted-foreground">
                        Anexe contrato e demais documentos do colaborador (PDF ou imagem).
                      </p>
                    </div>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 pb-4">
                    <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
                        <div className="space-y-1.5">
                          <Label className="text-xs text-muted-foreground">Título</Label>
                          <Input
                            value={documentTitle}
                            onChange={(event) => setDocumentTitle(event.target.value)}
                            placeholder="Contrato"
                          />
                        </div>
                        <div>
                          <Label className="mb-1.5 block text-xs text-muted-foreground">Arquivo</Label>
                          <Input
                            type="file"
                            accept=".pdf,image/*"
                            disabled={isUploadingDocument || uploadStaffDocument.isPending}
                            onChange={handleStaffDocumentFileChange}
                          />
                        </div>
                      </div>
                      {staffDocumentsQuery.isLoading ? (
                        <p className="text-sm text-muted-foreground">Carregando documentos...</p>
                      ) : (staffDocumentsQuery.data?.length ?? 0) === 0 ? (
                        <p className="text-sm text-muted-foreground">Nenhum documento anexado ainda.</p>
                      ) : (
                        <div className="space-y-2">
                          {staffDocumentsQuery.data?.map((document) => (
                            <div
                              key={document.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border px-3 py-2"
                            >
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium text-foreground">{document.title}</p>
                                <p className="truncate text-xs text-muted-foreground">{document.fileName}</p>
                              </div>
                              <div className="flex gap-1">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8"
                                  title="Abrir"
                                  onClick={() => {
                                    if (!openDataUrlFile(document.fileData)) {
                                      toast({ variant: "destructive", title: "Não foi possível abrir o arquivo." });
                                    }
                                  }}
                                >
                                  <FileText className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8"
                                  title="Baixar"
                                  onClick={() => {
                                    if (!downloadDataUrlFile(document.fileData, document.fileName || "documento")) {
                                      toast({ variant: "destructive", title: "Não foi possível baixar o arquivo." });
                                    }
                                  }}
                                >
                                  <Download className="h-4 w-4" />
                                </Button>
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="ghost"
                                  className="h-8 w-8 text-destructive"
                                  title="Excluir"
                                  disabled={deleteStaffDocument.isPending}
                                  onClick={() => deleteStaffDocument.mutate(document.id)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </AccordionContent>
                </AccordionItem>
              ) : null}

              <AccordionItem value="portal" className="border-b-0">
                <AccordionTrigger className="px-4 py-3 hover:no-underline">
                  <div className="text-left">
                    <p className="text-sm font-semibold text-foreground">Acesso ao portal</p>
                    <p className="text-xs text-muted-foreground">
                      Defina se o colaborador tera login para acessar o sistema.
                    </p>
                  </div>
                </AccordionTrigger>
                <AccordionContent className="px-4 pb-4">
                  <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                    <FormField
                      control={form.control}
                      name="portalAccess"
                      render={({ field }) => (
                        <FormItem className="space-y-0 rounded-lg border border-border/80 bg-muted/10 p-3">
                          <div className="flex items-center justify-between gap-4">
                            <div>
                              <FormLabel className="m-0 text-sm font-medium">Acesso ao portal do colaborador</FormLabel>
                              <p className="text-xs text-muted-foreground mt-1">
                                Ative para criar login e permitir que este profissional acesse o sistema.
                              </p>
                            </div>
                            <FormControl>
                              <Switch checked={!!field.value} onCheckedChange={field.onChange} />
                            </FormControl>
                          </div>
                        </FormItem>
                      )}
                    />

                    {portalAccessEnabled ? (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <FormField
                          control={form.control}
                          name="portalUsername"
                          render={({ field }) => (
                            <FormItem>
                              <FormLabel>Usuário de acesso *</FormLabel>
                              <FormControl>
                                <Input
                                  {...field}
                                  value={field.value ?? ""}
                                  placeholder="ex: maria.cuidador"
                                  onChange={(event) => field.onChange(event.target.value.toLowerCase())}
                                />
                              </FormControl>
                              <p className="text-xs text-muted-foreground">
                                Use letras minusculas, numeros e ponto.
                              </p>
                              <FormMessage />
                            </FormItem>
                          )}
                        />

                        <FormItem>
                          <FormLabel>
                            Senha {staff?.portalUserId ? "(opcional para alterar)" : "*"}
                          </FormLabel>
                          <div className="relative">
                            <Input
                              type={showPortalPassword ? "text" : "password"}
                              value={portalPassword}
                              placeholder={staff?.portalUserId ? "Deixe em branco para manter" : "Senha de acesso"}
                              onChange={(event) => setPortalPassword(event.target.value)}
                            />
                            <button
                              type="button"
                              aria-label={showPortalPassword ? "Ocultar senha" : "Mostrar senha"}
                              onClick={() => setShowPortalPassword((current) => !current)}
                              className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                            >
                              {showPortalPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {staff?.portalUserId
                              ? "Preencha apenas se quiser trocar a senha."
                              : "Senha usada no primeiro acesso do colaborador."}
                          </p>
                        </FormItem>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-border p-3 text-xs text-muted-foreground">
                        Portal desativado. Ative para criar o usuário e senha de acesso deste colaborador.
                      </div>
                    )}
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
            </div>
            <div className="flex shrink-0 justify-end gap-2 border-t border-border bg-background/95 px-6 py-4 backdrop-blur">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
                Cancelar
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isProcessingPhoto
                  ? "Processando foto..."
                  : isSaving
                    ? "Salvando..."
                    : staff
                      ? "Salvar"
                      : "Adicionar"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}





