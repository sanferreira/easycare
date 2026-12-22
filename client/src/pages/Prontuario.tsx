import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { useEnvironmentSettings } from "@/hooks/use-environment-settings";
import { useResidents } from "@/hooks/use-residents";
import { useStaff } from "@/hooks/use-staff";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  Plus, FileText, Stethoscope, Heart, Users2,
  Activity, Thermometer, Wind, Smile, Lock, Eye, EyeOff, Globe, Trash2, Pencil, Pill, AlertTriangle, Check, ChevronsUpDown, Printer, MapPin, Link2, MessageCircle,
  Phone, Mail, type LucideIcon,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { MedicalRecord, Comorbidity, FamilyMember, Medication, MedicationAdministration, Occurrence } from "@shared/schema";
import { digitsOnly, maskCpf, maskPhoneBR } from "@/lib/masks";
import { canAccessRoute, canEditRoute } from "@/lib/permissions";
import { toDateInputValue } from "@/lib/date";
import { printHtmlDocument } from "@/lib/print";
import { ResidentMedicationSection } from "@/components/prontuario/ResidentMedicationSection";
import { ResidentOccurrenceSection } from "@/components/prontuario/ResidentOccurrenceSection";
import { cn } from "@/lib/utils";

type ProntuarioTab = "evolution" | "diagnoses" | "medications" | "occurrences" | "family";
type MedicationSectionTab = "medicações" | "agenda" | "historico";
type MedicalRecordWithStaff = MedicalRecord & { staffName?: string | null };
type MedicationWithResident = Medication & { residentName?: string | null };
type MedicationAdministrationWithDetails = MedicationAdministration & {
  medicationName?: string | null;
  residentName?: string | null;
  administeredByName?: string | null;
};
type OccurrenceWithResident = Occurrence & { residentName?: string | null };

const evolutionSchema = z.object({
  date: z.string().min(1, "Data obrigatória"),
  type: z.enum(["evolution", "note", "prescription"]),
  staffId: z.coerce.number().optional().nullable(),
  title: z.string().optional(),
  content: z.string().min(1, "Conteúdo obrigatório"),
  visibility: z.enum(["internal", "shared"]),
  bloodPressure: z.string().optional(),
  heartRate: z.coerce.number().optional().nullable(),
  temperature: z.coerce.number().optional().nullable(),
  oxygenSat: z.coerce.number().optional().nullable(),
  weight: z.coerce.number().optional().nullable(),
  glucoseLevel: z.coerce.number().optional().nullable(),
  mood: z.string().optional(),
  dailyChecklist: z.object({
    feeding: z.boolean().default(false),
    bath: z.boolean().default(false),
    afternoonCoffee: z.boolean().default(false),
    rest: z.boolean().default(false),
  }).optional(),
});

const comorbiditySchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  icd10: z.string().optional(),
  severity: z.enum(["mild", "moderate", "severe"]),
  notes: z.string().optional(),
  diagnosedAt: z.string().optional(),
});

const familySchema = z.object({
  name: z.string().min(1, "Nome obrigatório"),
  relationship: z.string().min(1, "Parentesco obrigatório"),
  phone: z.string().min(1, "Telefone obrigatório"),
  phone2: z.string().optional(),
  email: z.string().optional(),
  cpf: z.string().optional(),
  address: z.string().optional(),
  isPrimary: z.boolean().default(false),
  portalAccess: z.boolean().default(false),
  portalUsername: z.string().optional(),
  portalPassword: z.string().optional(),
});

const SEVERITY_MAP = {
  mild: { label: "Leve", color: "#22C55E" },
  moderate: { label: "Moderada", color: "#F59E0B" },
  severe: { label: "Grave", color: "#EF4444" },
};

const TYPE_MAP = {
  evolution: { label: "Evolução Diária", color: "#1F6FEB" },
  note: { label: "Anotação", color: "#64748B" },
  anamnese: { label: "Anamnese", color: "#22D3EE" },
  prescription: { label: "Prescrição", color: "#22C55E" },
};

function ProntuarioEmpty({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex min-h-[200px] flex-col items-center justify-center px-4 py-12 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">{text}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

function TabPanelHeader({
  title,
  subtitle,
  count,
  actions,
}: {
  title: string;
  subtitle: string;
  count?: number;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 border-b border-border/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <h2 className="truncate text-sm font-semibold text-foreground">{title}</h2>
          {typeof count === "number" ? (
            <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px]">
              {count}
            </Badge>
          ) : null}
        </div>
        <p className="text-[11px] text-muted-foreground">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-1.5">{actions}</div> : null}
    </div>
  );
}

const MEDICATION_STATUS_LABELS: Record<string, string> = {
  active: "Ativo",
  suspended: "Suspenso",
};

const MEDICATION_ADMINISTRATION_STATUS_LABELS: Record<string, string> = {
  given: "Administrado",
  skipped: "Não administrado",
  refused: "Recusado",
  late: "Atrasado",
};

const OCCURRENCE_SEVERITY_LABELS: Record<string, string> = {
  low: "Leve",
  medium: "Moderada",
  high: "Grave",
  critical: "Critica",
};

const OCCURRENCE_STATUS_LABELS: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  resolved: "Resolvida",
};

const MOOD_MAP: Record<string, string> = {
  bom: "😊 Bom",
  regular: "😐 Regular",
  agitado: "😤 Agitado",
  sonolento: "😴 Sonolento",
  ansioso: "😟 Ansioso",
  triste: "😢 Triste",
};

const DAILY_CHECKLIST_OPTIONS = [
  { key: "feeding", label: "Alimentacao" },
  { key: "bath", label: "Banho" },
  { key: "afternoonCoffee", label: "Cafe da tarde" },
  { key: "rest", label: "Descanso" },
] as const;

type DailyChecklistKey = (typeof DAILY_CHECKLIST_OPTIONS)[number]["key"];
type FamilyPortalInviteResponse = {
  url: string;
  expiresAt: string;
  whatsappText: string;
};

function createEmptyDailyChecklist(): Record<DailyChecklistKey, boolean> {
  return {
    feeding: false,
    bath: false,
    afternoonCoffee: false,
    rest: false,
  };
}

function buildFamilyInviteWhatsappUrl(phone: string | null | undefined, text: string): string | null {
  const digits = digitsOnly(phone ?? "");
  if (!digits) return null;
  const phoneNumber = digits.startsWith("55") ? digits : `55${digits}`;
  return `https://wa.me/${phoneNumber}?text=${encodeURIComponent(text)}`;
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.clipboard) return false;
  await navigator.clipboard.writeText(text);
  return true;
}

function parseDailyChecklist(raw: unknown): Record<DailyChecklistKey, boolean> {
  if (typeof raw !== "string" || raw.trim().length === 0) return createEmptyDailyChecklist();
  try {
    const parsed = JSON.parse(raw) as Partial<Record<DailyChecklistKey, unknown>>;
    return {
      feeding: parsed.feeding === true,
      bath: parsed.bath === true,
      afternoonCoffee: parsed.afternoonCoffee === true,
      rest: parsed.rest === true,
    };
  } catch {
    return createEmptyDailyChecklist();
  }
}

function getResidentAge(birthDate?: string | null): number | null {
  if (!birthDate) return null;
  const birth = new Date(`${birthDate}T00:00:00`);
  if (Number.isNaN(birth.getTime())) return null;

  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const monthDiff = today.getMonth() - birth.getMonth();
  if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birth.getDate())) {
    age -= 1;
  }
  return age >= 0 ? age : null;
}

const RECENT_RESIDENTS_STORAGE_KEY = "easycare:prontuario:recent-residents";
const MAX_RECENT_RESIDENTS = 5;

function loadRecentResidentIds(): number[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_RESIDENTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((value) => Number(value))
      .filter((value) => Number.isInteger(value) && value > 0)
      .slice(0, MAX_RECENT_RESIDENTS);
  } catch {
    return [];
  }
}

function saveRecentResidentIds(ids: number[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(RECENT_RESIDENTS_STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // ignore localStorage failures
  }
}

function getResidentSelectorSubtitle(resident: any): string {
  if (!resident) return "Busque por nome ou quarto";
  const age = getResidentAge(resident.birthDate);
  const parts: string[] = [];
  if (resident.roomNumber) parts.push(`Quarto ${resident.roomNumber}`);
  if (age !== null) parts.push(`${age} anos`);
  return parts.length > 0 ? parts.join(" | ") : "Sem quarto";
}

function ProntuarioResidentAvatar({
  resident,
  size = "sm",
}: {
  resident?: any | null;
  size?: "xs" | "sm" | "lg";
}) {
  const sizeClass = size === "lg"
    ? "h-12 w-12 text-lg"
    : size === "xs"
      ? "h-7 w-7 text-[11px]"
      : "h-8 w-8 text-xs";
  const name = String(resident?.name ?? "?");
  const initial = name.charAt(0).toUpperCase() || "?";

  if (resident?.photoUrl) {
    return (
      <img
        src={resident.photoUrl}
        alt={name}
        className={`${sizeClass} shrink-0 rounded-full border border-border object-cover`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full font-bold text-white`}
      style={{ background: "linear-gradient(135deg, #1F6FEB, #22D3EE)" }}
    >
      {initial}
    </div>
  );
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function formatRecordDate(value?: string | Date | null): string {
  if (!value) return "-";
  const dateText = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? `${value}T00:00:00`
    : value;
  const parsed = new Date(dateText);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleDateString("pt-BR");
}

function formatReportDateTime(value?: string | Date | null): string {
  if (!value) return "-";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "-";
  return parsed.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatOptionalValue(value: unknown, suffix = ""): string {
  if (value === null || value === undefined || value === "") return "-";
  return `${value}${suffix}`;
}

async function fetchReportArray<T>(url: string, fallbackMessage: string): Promise<T[]> {
  const res = await fetch(url, { credentials: "include" });
  if (res.status === 403) return [];
  if (!res.ok) throw new Error(fallbackMessage);
  const data = await res.json();
  return Array.isArray(data) ? data as T[] : [];
}

export default function Prontuario() {
  const [selectedResident, setSelectedResident] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<ProntuarioTab>("evolution");
  const [focusedMedicationId, setFocusedMedicationId] = useState<number | null>(null);
  const [focusedMedicationScheduledFor, setFocusedMedicationScheduledFor] = useState<string | null>(null);
  const [medicationInitialTab, setMedicationInitialTab] = useState<MedicationSectionTab | undefined>(undefined);
  const [residentSelectorOpen, setResidentSelectorOpen] = useState(false);
  const [recentResidentIds, setRecentResidentIds] = useState<number[]>(() => loadRecentResidentIds());
  const [evolutionOpen, setEvolutionOpen] = useState(false);
  const [comorbidityOpen, setComorbidityOpen] = useState(false);
  const [familyOpen, setFamilyOpen] = useState(false);
  const [editingFamily, setEditingFamily] = useState<FamilyMember | null>(null);
  const [showPortalPassword, setShowPortalPassword] = useState(false);
  const [routeLocation] = useLocation();
  const routeSearch = useSearch();
  const { toast } = useToast();
  const { confirm, confirmDialog } = useConfirmDialog();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const { data: environmentSettings } = useEnvironmentSettings();
  const { data: residents = [], isLoading: residentsLoading } = useResidents({ status: "active" });
  const { data: staffMembers = [] } = useStaff();
  const canViewProntuario = canAccessRoute(user?.role, "/prontuario", environmentSettings?.roleRoutes);
  const canEditProntuario = canEditRoute(
    user?.role,
    "/prontuario",
    environmentSettings?.roleRoutes,
    environmentSettings?.roleEditRoutes,
  );
  const sortedResidents = useMemo(
    () =>
      [...residents].sort((left: any, right: any) =>
        String(left?.name ?? "").localeCompare(String(right?.name ?? ""), "pt-BR"),
      ),
    [residents],
  );
  const recentResidents = useMemo(
    () =>
      recentResidentIds
        .map((id) => sortedResidents.find((item: any) => item.id === id))
        .filter((item): item is any => Boolean(item)),
    [recentResidentIds, sortedResidents],
  );
  const nonRecentResidents = useMemo(() => {
    const recentSet = new Set(recentResidents.map((item) => item.id));
    return sortedResidents.filter((item: any) => !recentSet.has(item.id));
  }, [recentResidents, sortedResidents]);
  const activeStaffMembers = useMemo(
    () =>
      [...staffMembers]
        .filter((member: any) => member.active !== false)
        .sort((left: any, right: any) => String(left?.name ?? "").localeCompare(String(right?.name ?? ""), "pt-BR")),
    [staffMembers],
  );

  const resident = residents.find((r: any) => r.id === selectedResident);
  const residentAge = getResidentAge(resident?.birthDate);

  useEffect(() => {
    const params = new URLSearchParams(routeSearch);
    const requestedResidentId = Number(params.get("residentId"));
    const requestedMedicationId = Number(params.get("medicationId"));
    const requestedTab = params.get("tab");
    const requestedMedicationTab = params.get("medicationTab");
    const requestedScheduledFor = params.get("scheduledFor");

    if (Number.isInteger(requestedResidentId) && requestedResidentId > 0) {
      setSelectedResident(requestedResidentId);
    }
    if (
      requestedTab === "evolution"
      || requestedTab === "diagnoses"
      || requestedTab === "medications"
      || requestedTab === "occurrences"
      || requestedTab === "family"
    ) {
      setActiveTab(requestedTab);
    }
    setFocusedMedicationId(Number.isInteger(requestedMedicationId) && requestedMedicationId > 0 ? requestedMedicationId : null);
    setFocusedMedicationScheduledFor(requestedScheduledFor || null);
    setMedicationInitialTab(
      requestedMedicationTab === "medicações"
      || requestedMedicationTab === "agenda"
      || requestedMedicationTab === "historico"
        ? requestedMedicationTab
        : requestedMedicationId > 0
          ? "agenda"
          : undefined,
    );
  }, [routeLocation, routeSearch]);

  useEffect(() => {
    if (!selectedResident) return;
    setRecentResidentIds((previous) => {
      const next = [selectedResident, ...previous.filter((id) => id !== selectedResident)].slice(0, MAX_RECENT_RESIDENTS);
      saveRecentResidentIds(next);
      return next;
    });
  }, [selectedResident]);

  useEffect(() => {
    const residentIdSet = new Set(residents.map((item: any) => item.id));
    setRecentResidentIds((previous) => {
      const next = previous.filter((id) => residentIdSet.has(id));
      if (next.length !== previous.length) {
        saveRecentResidentIds(next);
      }
      return next;
    });
  }, [residents]);

  const { data: records = [] } = useQuery<MedicalRecordWithStaff[]>({
    queryKey: ["/api/residents", selectedResident, "medical-records"],
    queryFn: async () => {
      const res = await fetch(`/api/residents/${selectedResident}/medical-records`, { credentials: "include" });
      return res.json();
    },
    enabled: !!selectedResident,
  });

  const { data: comorbidities = [] } = useQuery<Comorbidity[]>({
    queryKey: ["/api/residents", selectedResident, "comorbidities"],
    queryFn: async () => {
      const res = await fetch(`/api/residents/${selectedResident}/comorbidities`, { credentials: "include" });
      return res.json();
    },
    enabled: !!selectedResident,
  });

  const { data: family = [] } = useQuery<FamilyMember[]>({
    queryKey: ["/api/residents", selectedResident, "family"],
    queryFn: async () => {
      const res = await fetch(`/api/residents/${selectedResident}/family`, { credentials: "include" });
      return res.json();
    },
    enabled: !!selectedResident,
  });

  const { data: medications = [] } = useQuery<MedicationWithResident[]>({
    queryKey: ["/api/medications", "prontuario-report", selectedResident],
    queryFn: () =>
      fetchReportArray<MedicationWithResident>(
        `/api/medications?residentId=${selectedResident}`,
        "Erro ao carregar medicações.",
      ),
    enabled: !!selectedResident,
  });

  const { data: medicationAdministrations = [] } = useQuery<MedicationAdministrationWithDetails[]>({
    queryKey: ["/api/medication-administrations", "prontuario-report", selectedResident],
    queryFn: () =>
      fetchReportArray<MedicationAdministrationWithDetails>(
        `/api/medication-administrations?residentId=${selectedResident}`,
        "Erro ao carregar historico de medicações.",
      ),
    enabled: !!selectedResident,
  });

  const { data: occurrences = [] } = useQuery<OccurrenceWithResident[]>({
    queryKey: ["/api/occurrences", "prontuario-report", selectedResident],
    queryFn: () =>
      fetchReportArray<OccurrenceWithResident>(
        `/api/occurrences?residentId=${selectedResident}`,
        "Erro ao carregar ocorrências.",
      ),
    enabled: !!selectedResident,
  });

  // Evolution form
  const evolutionForm = useForm<z.infer<typeof evolutionSchema>>({
    resolver: zodResolver(evolutionSchema),
    defaultValues: {
      date: toDateInputValue(),
      type: "evolution",
      staffId: undefined,
      visibility: "internal",
      content: "",
      dailyChecklist: createEmptyDailyChecklist(),
    },
  });

  const createRecord = useMutation({
    mutationFn: async (data: z.infer<typeof evolutionSchema>) => {
      const payload = {
        ...data,
        staffId: data.staffId ? Number(data.staffId) : null,
        dailyChecklist: JSON.stringify(data.dailyChecklist ?? createEmptyDailyChecklist()),
      };
      const res = await fetch(`/api/residents/${selectedResident}/medical-records`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Erro ao salvar");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "medical-records"] });
      setEvolutionOpen(false);
      evolutionForm.reset({
        date: toDateInputValue(),
        type: "evolution",
        staffId: undefined,
        visibility: "internal",
        content: "",
        title: "",
        bloodPressure: "",
        heartRate: null,
        temperature: null,
        oxygenSat: null,
        weight: null,
        glucoseLevel: null,
        mood: "",
        dailyChecklist: createEmptyDailyChecklist(),
      });
      toast({ title: "Registro salvo com sucesso" });
    },
    onError: () => toast({ variant: "destructive", title: "Erro ao salvar registro" }),
  });

  // Comorbidity form
  const comorbidityForm = useForm<z.infer<typeof comorbiditySchema>>({
    resolver: zodResolver(comorbiditySchema),
    defaultValues: { severity: "moderate", name: "" },
  });

  const createComorbidity = useMutation({
    mutationFn: async (data: z.infer<typeof comorbiditySchema>) => {
      const res = await fetch(`/api/residents/${selectedResident}/comorbidities`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Erro");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "comorbidities"] });
      setComorbidityOpen(false);
      comorbidityForm.reset();
      toast({ title: "Diagnóstico adicionado" });
    },
  });

  // Family form
  const familyForm = useForm<z.infer<typeof familySchema>>({
    resolver: zodResolver(familySchema),
    defaultValues: { isPrimary: false, name: "", relationship: "", phone: "", portalAccess: false, portalUsername: "", portalPassword: "" },
  });
  const portalAccessValue = familyForm.watch("portalAccess");

  const createFamily = useMutation({
    mutationFn: async (data: z.infer<typeof familySchema>) => {
      if (data.portalAccess && (!data.portalPassword || data.portalPassword.length < 4)) {
        throw new Error("Senha obrigatória para acesso ao portal (mín. 4 caracteres)");
      }
      const res = await fetch(`/api/residents/${selectedResident}/family`, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error("Erro ao cadastrar familiar");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "family"] });
      setFamilyOpen(false);
      setShowPortalPassword(false);
      familyForm.reset();
      toast({ title: "Familiar cadastrado", description: "Acesso ao portal configurado com sucesso." });
    },
    onError: (err: Error) => toast({ variant: "destructive", title: err.message }),
  });

  const updateFamily = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: z.infer<typeof familySchema> }) => {
      const payload: Record<string, unknown> = { ...data };
      if (!payload.portalPassword) delete payload.portalPassword;
      const res = await fetch(`/api/family/${id}`, {
        method: "PUT", credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error("Erro ao atualizar familiar");
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "family"] });
      setFamilyOpen(false);
      setEditingFamily(null);
      setShowPortalPassword(false);
      familyForm.reset();
      toast({ title: "Familiar atualizado com sucesso" });
    },
    onError: (err: Error) => toast({ variant: "destructive", title: err.message }),
  });

  const deleteRecord = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/medical-records/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Erro ao excluir registro");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "medical-records"] });
      toast({ title: "Registro excluído" });
    },
    onError: () => toast({ variant: "destructive", title: "Erro ao excluir registro" }),
  });

  const deleteComorbidity = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/comorbidities/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Erro ao excluir diagnóstico");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "comorbidities"] });
      toast({ title: "Diagnóstico excluído" });
    },
    onError: () => toast({ variant: "destructive", title: "Erro ao excluir diagnóstico" }),
  });

  const deleteFamily = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch(`/api/family/${id}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Erro ao excluir familiar");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "family"] });
      toast({ title: "Familiar removido" });
    },
    onError: () => toast({ variant: "destructive", title: "Erro ao remover familiar" }),
  });

  const generateFamilyInvite = useMutation({
    mutationFn: async ({ family }: { family: FamilyMember; openWhatsapp?: boolean }) => {
      const res = await fetch(`/api/family/${family.id}/portal-invite`, {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new Error(data?.message || "Erro ao gerar convite");
      }
      return res.json() as Promise<FamilyPortalInviteResponse>;
    },
    onSuccess: async (data, variables) => {
      queryClient.invalidateQueries({ queryKey: ["/api/residents", selectedResident, "family"] });
      try {
        await copyTextToClipboard(data.whatsappText || data.url);
      } catch {}

      if (variables.openWhatsapp) {
        const whatsappUrl = buildFamilyInviteWhatsappUrl(variables.family.phone, data.whatsappText || data.url);
        if (whatsappUrl) window.open(whatsappUrl, "_blank", "noopener,noreferrer");
      }

      toast({
        title: "Convite gerado",
        description: variables.openWhatsapp
          ? "Mensagem pronta para envio pelo WhatsApp."
          : "Texto do convite copiado.",
      });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: error.message || "Erro ao gerar convite" });
    },
  });

  const printEvolutionReport = () => {
    if (!resident) {
      toast({ variant: "destructive", title: "Selecione um paciente." });
      return;
    }

    const reportRecords = records.filter((record) => record.type === "evolution" || record.type === "note");

    const residentAddress = [
      (resident as any).address,
      (resident as any).addressNumber,
      (resident as any).addressComplement,
      (resident as any).neighborhood,
      (resident as any).city,
      (resident as any).state,
    ].filter(Boolean).join(", ");
    const generatedAt = format(new Date(), "dd/MM/yyyy HH:mm", { locale: ptBR });
    const emptyHtml = (text: string) => `<p class="empty">${escapeHtml(text)}</p>`;

    const diagnosesHtml = comorbidities.length > 0
      ? `
        <table>
          <thead>
            <tr>
              <th>Diagnostico</th>
              <th>CID-10</th>
              <th>Gravidade</th>
              <th>Data</th>
              <th>Observações</th>
            </tr>
          </thead>
          <tbody>
            ${comorbidities.map((item) => `
              <tr>
                <td>${escapeHtml(item.name)}</td>
                <td>${escapeHtml(item.icd10 || "-")}</td>
                <td>${escapeHtml(SEVERITY_MAP[item.severity as keyof typeof SEVERITY_MAP]?.label ?? item.severity ?? "-")}</td>
                <td>${escapeHtml(formatRecordDate(item.diagnosedAt))}</td>
                <td>${escapeHtml(item.notes || "-")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : emptyHtml("Nenhum diagnostico/comorbidade registrado.");

    const medicationsHtml = medications.length > 0
      ? `
        <table>
          <thead>
            <tr>
              <th>Medicação</th>
              <th>Dose</th>
              <th>Frequencia</th>
              <th>Horario</th>
              <th>Via</th>
              <th>Status</th>
              <th>Prescritor</th>
            </tr>
          </thead>
          <tbody>
            ${medications.map((item) => `
              <tr>
                <td>${escapeHtml(item.name)}</td>
                <td>${escapeHtml(item.dosage)}</td>
                <td>${escapeHtml(item.frequency)}</td>
                <td>${escapeHtml(item.scheduleTime || "-")}</td>
                <td>${escapeHtml(item.route || "-")}</td>
                <td>${escapeHtml(MEDICATION_STATUS_LABELS[item.status] ?? item.status ?? "-")}</td>
                <td>${escapeHtml(item.prescribedBy || "-")}</td>
              </tr>
              ${item.notes ? `<tr><td colspan="7" class="notes"><strong>Obs.:</strong> ${escapeHtml(item.notes)}</td></tr>` : ""}
            `).join("")}
          </tbody>
        </table>
      `
      : emptyHtml("Nenhuma medicação registrada.");

    const recentMedicationAdministrations = [...medicationAdministrations]
      .sort((left, right) => {
        const leftTime = new Date(left.administeredAt ?? left.scheduledFor ?? 0).getTime();
        const rightTime = new Date(right.administeredAt ?? right.scheduledFor ?? 0).getTime();
        return rightTime - leftTime;
      })
      .slice(0, 30);
    const medicationAdministrationsHtml = recentMedicationAdministrations.length > 0
      ? `
        <table>
          <thead>
            <tr>
              <th>Medicação</th>
              <th>Previsto</th>
              <th>Registrado</th>
              <th>Status</th>
              <th>Profissional</th>
              <th>Observações</th>
            </tr>
          </thead>
          <tbody>
            ${recentMedicationAdministrations.map((item) => `
              <tr>
                <td>${escapeHtml(item.medicationName || "-")}</td>
                <td>${escapeHtml(formatReportDateTime(item.scheduledFor))}</td>
                <td>${escapeHtml(formatReportDateTime(item.administeredAt))}</td>
                <td>${escapeHtml(MEDICATION_ADMINISTRATION_STATUS_LABELS[item.status] ?? item.status ?? "-")}</td>
                <td>${escapeHtml(item.administeredByName || "-")}</td>
                <td>${escapeHtml(item.notes || "-")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : emptyHtml("Nenhuma administração de medicação registrada.");

    const recentOccurrences = [...occurrences]
      .sort((left, right) => new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime())
      .slice(0, 30);
    const occurrencesHtml = recentOccurrences.length > 0
      ? `
        <table>
          <thead>
            <tr>
              <th>Data</th>
              <th>Tipo</th>
              <th>Gravidade</th>
              <th>Status</th>
              <th>Descricao</th>
              <th>Resolucao</th>
            </tr>
          </thead>
          <tbody>
            ${recentOccurrences.map((item) => `
              <tr>
                <td>${escapeHtml(formatReportDateTime(item.createdAt))}</td>
                <td>${escapeHtml(item.type)}</td>
                <td>${escapeHtml(OCCURRENCE_SEVERITY_LABELS[item.severity] ?? item.severity ?? "-")}</td>
                <td>${escapeHtml(OCCURRENCE_STATUS_LABELS[item.status] ?? item.status ?? "-")}</td>
                <td>${escapeHtml(item.description)}</td>
                <td>${escapeHtml(item.resolution || "-")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : emptyHtml("Nenhuma ocorrência registrada.");

    const familyHtml = family.length > 0
      ? `
        <table>
          <thead>
            <tr>
              <th>Nome</th>
              <th>Parentesco</th>
              <th>Telefone</th>
              <th>E-mail</th>
              <th>Principal</th>
            </tr>
          </thead>
          <tbody>
            ${family.map((item) => `
              <tr>
                <td>${escapeHtml(item.name)}</td>
                <td>${escapeHtml(item.relationship)}</td>
                <td>${escapeHtml(item.phone || "-")}</td>
                <td>${escapeHtml(item.email || "-")}</td>
                <td>${escapeHtml(item.isPrimary ? "Sim" : "Não")}</td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      `
      : emptyHtml("Nenhum familiar cadastrado.");

    const rowsHtml = reportRecords.map((record) => {
      const typeInfo = TYPE_MAP[record.type as keyof typeof TYPE_MAP] ?? { label: record.type, color: "#64748B" };
      const checklist = parseDailyChecklist(record.dailyChecklist);
      const completedChecklistItems = DAILY_CHECKLIST_OPTIONS
        .filter((option) => checklist[option.key])
        .map((option) => option.label)
        .join(", ");
      const professionalName = record.staffName
        ?? activeStaffMembers.find((member: any) => member.id === record.staffId)?.name
        ?? "-";
      const vitals = [
        ["PA", record.bloodPressure],
        ["FC", record.heartRate ? `${record.heartRate} bpm` : null],
        ["Temp.", record.temperature ? `${record.temperature} C` : null],
        ["SpO2", record.oxygenSat ? `${record.oxygenSat}%` : null],
        ["Peso", record.weight ? `${record.weight} kg` : null],
        ["Glicemia", record.glucoseLevel ? `${record.glucoseLevel} mg/dL` : null],
        ["Humor", record.mood ? MOOD_MAP[record.mood] ?? record.mood : null],
      ]
        .filter(([, value]) => Boolean(value))
        .map(([label, value]) => `<span><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</span>`)
        .join("");

      return `
        <section class="record">
          <div class="record-head">
            <div>
              <strong>${escapeHtml(typeInfo.label)}</strong>
              <span>${escapeHtml(formatRecordDate(record.date))}</span>
            </div>
            <span>${escapeHtml(record.visibility === "shared" ? "Compartilhado" : "Interno")}</span>
          </div>
          <div class="meta">
            <span><strong>Profissional:</strong> ${escapeHtml(professionalName)}</span>
            <span><strong>Titulo:</strong> ${escapeHtml(record.title || "-")}</span>
          </div>
          ${vitals ? `<div class="vitals">${vitals}</div>` : ""}
          ${completedChecklistItems ? `<p class="checklist"><strong>Checklist:</strong> ${escapeHtml(completedChecklistItems)}</p>` : ""}
          <p class="content">${escapeHtml(record.content)}</p>
        </section>
      `;
    }).join("");

    const printed = printHtmlDocument(`
      <!doctype html>
      <html lang="pt-BR">
        <head>
          <meta charset="utf-8" />
          <title>Relatório Clínico - ${escapeHtml(resident.name)}</title>
          <style>
            body { margin: 28px; color: #111827; font-family: Arial, sans-serif; }
            header { border-bottom: 2px solid #111827; padding-bottom: 14px; margin-bottom: 18px; }
            h1 { margin: 0; font-size: 22px; }
            h2 { margin: 22px 0 10px; font-size: 15px; }
            p { margin: 0; }
            .muted { color: #6b7280; font-size: 12px; }
            .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 18px; font-size: 12px; margin-top: 12px; }
            .record { break-inside: avoid; border: 1px solid #d1d5db; border-radius: 8px; padding: 12px; margin-bottom: 12px; }
            .record-head { display: flex; justify-content: space-between; gap: 12px; font-size: 13px; margin-bottom: 8px; }
            .record-head span, .meta span { color: #4b5563; font-size: 12px; }
            .meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; margin-bottom: 8px; }
            .vitals { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
            .vitals span { border: 1px solid #dbeafe; background: #eff6ff; border-radius: 999px; padding: 4px 7px; font-size: 11px; }
            .checklist { margin-bottom: 8px; color: #065f46; font-size: 12px; }
            .content { white-space: pre-wrap; line-height: 1.5; font-size: 12px; }
            table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 11px; }
            th { background: #f3f4f6; color: #374151; text-align: left; }
            th, td { border: 1px solid #d1d5db; padding: 7px; vertical-align: top; }
            .notes { background: #f9fafb; color: #4b5563; }
            .empty { border: 1px dashed #d1d5db; border-radius: 8px; color: #6b7280; padding: 10px; font-size: 12px; margin-bottom: 12px; }
            footer { margin-top: 16px; color: #6b7280; font-size: 11px; }
            @media print { body { margin: 18mm; } }
          </style>
        </head>
        <body>
          <header>
            <h1>Relatório Clínico do Paciente</h1>
            <p class="muted">EasyCare - gerado em ${escapeHtml(generatedAt)}</p>
          </header>

          <h2>Identificacao</h2>
          <div class="grid">
            <div><strong>Paciente:</strong> ${escapeHtml(resident.name)}</div>
            <div><strong>Idade:</strong> ${escapeHtml(residentAge !== null ? `${residentAge} anos` : "-")}</div>
            <div><strong>Quarto/Leito:</strong> ${escapeHtml(resident.roomNumber || "-")}</div>
            <div><strong>Tipo sanguineo:</strong> ${escapeHtml(resident.bloodType || "-")}</div>
            <div><strong>Responsável:</strong> ${escapeHtml(resident.contactName || "-")}</div>
            <div><strong>Telefone:</strong> ${escapeHtml(resident.contactPhone || "-")}</div>
            <div><strong>Atendimento:</strong> ${escapeHtml((resident as any).careType === "home_care" ? "Home Care" : "Instituicao")}</div>
            <div><strong>Endereço:</strong> ${escapeHtml(residentAddress || "-")}</div>
            <div><strong>Alergias:</strong> ${escapeHtml(resident.allergies || "-")}</div>
            <div><strong>Restricoes alimentares:</strong> ${escapeHtml(formatOptionalValue((resident as any).dietaryRestrictions))}</div>
          </div>

          <h2>Diagnosticos e Comorbidades</h2>
          ${diagnosesHtml}

          <h2>Medicações</h2>
          ${medicationsHtml}

          <h2>Administrações de Medicação - ultimos 30 registros</h2>
          ${medicationAdministrationsHtml}

          <h2>Ocorrências - ultimos 30 registros</h2>
          ${occurrencesHtml}

          <h2>Evoluções e Anotações</h2>
          ${rowsHtml || emptyHtml("Nenhuma evolução/anotação registrada.")}

          <h2>Familiares e Contatos</h2>
          ${familyHtml}

          <footer>Na impressão, selecione "Salvar como PDF" para exportar o relatório.</footer>
        </body>
      </html>
    `);
    if (!printed) {
      toast({ variant: "destructive", title: "Não foi possível gerar o PDF." });
    }
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative space-y-1.5">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
            <Stethoscope className="h-3 w-3" />
            Assistência clínica
          </div>
          <h1
            className="text-3xl font-semibold tracking-tight text-foreground"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Prontuário
          </h1>
          <p className="max-w-xl text-sm text-muted-foreground">
            Histórico médico, evolução diária e informações clínicas dos pacientes.
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
        <div className="flex items-center justify-between gap-3 border-b border-border/70 px-4 py-2.5">
          <p className="text-sm font-semibold text-foreground">Paciente</p>
          <p className="text-[11px] text-muted-foreground">
            {residentsLoading
              ? "Carregando..."
              : `${residents.length} ativo${residents.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <div className="space-y-3 p-3 sm:p-4">
            <div className="space-y-3">
              <Popover open={residentSelectorOpen} onOpenChange={setResidentSelectorOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    aria-expanded={residentSelectorOpen}
                    className="h-auto w-full justify-between rounded-xl px-3 py-2.5"
                    data-testid="resident-selector-combobox"
                    disabled={residentsLoading || residents.length === 0}
                  >
                    <div className="flex min-w-0 items-center gap-3 text-left">
                      <ProntuarioResidentAvatar resident={resident} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-foreground">
                          {resident ? resident.name : "Selecionar paciente"}
                        </p>
                        <p className="truncate text-xs text-muted-foreground">
                          {resident ? getResidentSelectorSubtitle(resident) : "Busque por nome ou quarto"}
                        </p>
                      </div>
                    </div>
                    <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
                  <Command>
                    <CommandInput placeholder="Buscar por nome ou quarto..." />
                    <CommandList>
                      <CommandEmpty>Nenhum paciente encontrado.</CommandEmpty>

                      {recentResidents.length > 0 && (
                        <CommandGroup heading="Recentes">
                          {recentResidents.map((item: any) => (
                            <CommandItem
                              key={`recent-${item.id}`}
                              value={`${item.name} ${item.roomNumber ?? ""} ${getResidentAge(item.birthDate) ?? ""}`}
                              onSelect={() => {
                                setSelectedResident(item.id);
                                setResidentSelectorOpen(false);
                              }}
                              data-testid={`resident-selector-recent-${item.id}`}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  selectedResident === item.id ? "opacity-100" : "opacity-0",
                                )}
                              />
                              <ProntuarioResidentAvatar resident={item} size="xs" />
                              <div className="flex min-w-0 flex-col">
                                <span className="truncate font-medium">{item.name}</span>
                                <span className="text-xs text-muted-foreground">{getResidentSelectorSubtitle(item)}</span>
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      )}

                      <CommandGroup heading="Todos os pacientes">
                        {nonRecentResidents.map((item: any) => (
                          <CommandItem
                            key={item.id}
                            value={`${item.name} ${item.roomNumber ?? ""} ${getResidentAge(item.birthDate) ?? ""}`}
                            onSelect={() => {
                              setSelectedResident(item.id);
                              setResidentSelectorOpen(false);
                            }}
                            data-testid={`resident-selector-${item.id}`}
                          >
                            <Check
                              className={cn(
                                "mr-2 h-4 w-4",
                                selectedResident === item.id ? "opacity-100" : "opacity-0",
                              )}
                              />
                              <ProntuarioResidentAvatar resident={item} size="xs" />
                              <div className="flex min-w-0 flex-col">
                                <span className="truncate font-medium">{item.name}</span>
                                <span className="text-xs text-muted-foreground">{getResidentSelectorSubtitle(item)}</span>
                              </div>
                          </CommandItem>
                        ))}
                      </CommandGroup>
                    </CommandList>
                  </Command>
                </PopoverContent>
              </Popover>
              {recentResidents.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Recentes:</span>
                  {recentResidents.map((item: any) => (
                    <Button
                      key={`quick-${item.id}`}
                      size="sm"
                      variant={selectedResident === item.id ? "default" : "outline"}
                      className="h-7 rounded-lg px-2 text-xs"
                      onClick={() => setSelectedResident(item.id)}
                      data-testid={`resident-selector-quick-${item.id}`}
                    >
                      {item.name}
                    </Button>
                  ))}
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2 text-xs text-muted-foreground"
                    onClick={() => {
                      setRecentResidentIds([]);
                      saveRecentResidentIds([]);
                    }}
                    data-testid="resident-selector-clear-recents"
                  >
                    Limpar
                  </Button>
                </div>
              ) : null}
            </div>
        </div>
      </div>

      {!selectedResident ? (
        <div className="overflow-hidden rounded-2xl border border-dashed border-border/70 bg-muted/10">
          <ProntuarioEmpty
            icon={FileText}
            title="Selecione um paciente"
            text="Escolha um paciente acima para abrir evolução, diagnósticos, medicações e familiares."
          />
        </div>
      ) : (
        <>
          {resident && (
            <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
              <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,hsl(var(--primary)/0.06),transparent_50%)]" />
              <div className="relative flex flex-wrap items-center gap-3 px-3 py-3 sm:px-4 sm:py-3.5">
                <ProntuarioResidentAvatar resident={resident} size="lg" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-lg font-semibold tracking-tight text-foreground" style={{ fontFamily: "var(--font-display)" }}>
                    {resident.name}
                  </p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {residentAge !== null && (
                      <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px] font-normal">
                        {residentAge} anos
                      </Badge>
                    )}
                    {resident.roomNumber ? (
                      <Badge variant="outline" className="h-5 rounded-md px-1.5 text-[10px] font-normal">
                        Quarto {resident.roomNumber}
                      </Badge>
                    ) : null}
                    {resident.bloodType ? (
                      <Badge variant="outline" className="h-5 rounded-md px-1.5 text-[10px] font-normal">
                        {resident.bloodType}
                      </Badge>
                    ) : null}
                    {resident.mobilityStatus ? (
                      <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px] font-normal capitalize">
                        {resident.mobilityStatus}
                      </Badge>
                    ) : null}
                    {resident.cognitiveStatus ? (
                      <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px] font-normal capitalize">
                        {resident.cognitiveStatus}
                      </Badge>
                    ) : null}
                    {(resident as any).careType === "home_care" || (resident as any).address ? (
                      <span className="inline-flex min-w-0 items-center gap-1 text-[11px] text-muted-foreground">
                        <MapPin className="h-3 w-3 shrink-0" />
                        <span className="truncate">
                          {(resident as any).address
                            ? [(resident as any).address, (resident as any).addressNumber, (resident as any).city].filter(Boolean).join(", ")
                            : "Home Care"}
                        </span>
                      </span>
                    ) : null}
                  </div>
                </div>
                {resident.allergies && resident.allergies !== "Nenhuma" && resident.allergies !== "Nenhuma conhecida" && (
                  <div className="flex w-full items-center gap-2 break-words rounded-xl border border-rose-200/80 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 sm:w-auto">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    Alergia: {resident.allergies}
                  </div>
                )}
              </div>
            </div>
          )}

          {!canViewProntuario ? (
            <div className="rounded-xl border border-dashed border-muted-foreground/40 p-6 text-sm text-muted-foreground">
              Sem permissão para visualizar o prontuário.
            </div>
          ) : (
          <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as ProntuarioTab)} className="space-y-4">
            <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-2xl bg-muted/50 p-1 sm:grid-cols-5">
              <TabsTrigger value="evolution" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm" data-testid="tab-evolution">
                <Activity className="h-3.5 w-3.5" />
                <span className="truncate">Evolução</span>
                <span className="rounded-md bg-background/40 px-1.5 text-[10px]">{records.length}</span>
              </TabsTrigger>
              <TabsTrigger value="diagnoses" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm" data-testid="tab-diagnoses">
                <Stethoscope className="h-3.5 w-3.5" />
                <span className="truncate">Diagnósticos</span>
                <span className="rounded-md bg-background/40 px-1.5 text-[10px]">{comorbidities.length}</span>
              </TabsTrigger>
              <TabsTrigger value="medications" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm" data-testid="tab-medications">
                <Pill className="h-3.5 w-3.5" />
                <span className="truncate">Medicações</span>
                <span className="rounded-md bg-background/40 px-1.5 text-[10px]">{medications.length}</span>
              </TabsTrigger>
              <TabsTrigger value="occurrences" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm" data-testid="tab-occurrences">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="truncate">Ocorrências</span>
                <span className="rounded-md bg-background/40 px-1.5 text-[10px]">{occurrences.length}</span>
              </TabsTrigger>
              <TabsTrigger value="family" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm col-span-2 sm:col-span-1" data-testid="tab-family">
                <Users2 className="h-3.5 w-3.5" />
                <span className="truncate">Familiares</span>
                <span className="rounded-md bg-background/40 px-1.5 text-[10px]">{family.length}</span>
              </TabsTrigger>
            </TabsList>

            <Dialog open={evolutionOpen} onOpenChange={setEvolutionOpen}>
                  <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                    <DialogHeader>
                      <DialogTitle>Registrar Evolução / Anotação</DialogTitle>
                    </DialogHeader>
                    <Form {...evolutionForm}>
                      <form onSubmit={evolutionForm.handleSubmit((d) => createRecord.mutate(d))} className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FormField control={evolutionForm.control} name="date" render={({ field }) => (
                            <FormItem>
                              <FormLabel>Data</FormLabel>
                              <FormControl><Input type="date" {...field} data-testid="input-record-date" /></FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />
                          <FormField control={evolutionForm.control} name="type" render={({ field }) => (
                            <FormItem>
                              <FormLabel>Tipo</FormLabel>
                              <Select onValueChange={field.onChange} defaultValue={field.value}>
                                <FormControl><SelectTrigger data-testid="select-record-type"><SelectValue /></SelectTrigger></FormControl>
                                <SelectContent>
                                  <SelectItem value="evolution">Evolução Diária</SelectItem>
                                  <SelectItem value="note">Anotação</SelectItem>
                                  <SelectItem value="prescription">Prescrição</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage />
                            </FormItem>
                          )} />
                        </div>

                        <FormField control={evolutionForm.control} name="staffId" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Profissional responsável</FormLabel>
                            <Select
                              value={field.value ? String(field.value) : "none"}
                              onValueChange={(value) => field.onChange(value === "none" ? undefined : Number(value))}
                            >
                              <FormControl>
                                <SelectTrigger data-testid="select-record-staff">
                                  <SelectValue placeholder="Selecionar profissional" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="none">Não informado</SelectItem>
                                {activeStaffMembers.map((member: any) => (
                                  <SelectItem key={member.id} value={String(member.id)}>
                                    {member.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )} />

                        <FormField control={evolutionForm.control} name="title" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Título (opcional)</FormLabel>
                            <FormControl><Input placeholder="Ex: Evolução matinal" {...field} /></FormControl>
                          </FormItem>
                        )} />

                        <FormField control={evolutionForm.control} name="content" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Conteúdo *</FormLabel>
                            <FormControl><Textarea rows={5} placeholder="Descreva o estado do paciente, procedimentos realizados, observações..." {...field} data-testid="textarea-record-content" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />

                        <div className="border border-border rounded-xl p-4 space-y-3">
                          <p className="text-sm font-semibold text-foreground">Checklist do dia</p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {DAILY_CHECKLIST_OPTIONS.map((option) => (
                              <FormField
                                key={option.key}
                                control={evolutionForm.control}
                                name={`dailyChecklist.${option.key}`}
                                render={({ field }) => (
                                  <FormItem className="flex items-center gap-2 rounded-lg border border-border/70 px-3 py-2">
                                    <FormControl>
                                      <Checkbox
                                        checked={Boolean(field.value)}
                                        onCheckedChange={(checked) => field.onChange(checked === true)}
                                      />
                                    </FormControl>
                                    <FormLabel className="m-0 cursor-pointer text-sm font-medium">
                                      {option.label}
                                    </FormLabel>
                                  </FormItem>
                                )}
                              />
                            ))}
                          </div>
                        </div>

                        {/* Vitals section */}
                        <div className="border border-border rounded-xl p-4 space-y-3">
                          <p className="text-sm font-semibold text-foreground flex items-center gap-2">
                            <Heart className="h-4 w-4 text-primary" />Sinais Vitais (opcional)
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                            <FormField control={evolutionForm.control} name="bloodPressure" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">Pressão Arterial</FormLabel>
                                <FormControl><Input placeholder="120/80" {...field} data-testid="input-blood-pressure" /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="heartRate" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">FC (bpm)</FormLabel>
                                <FormControl><Input type="number" placeholder="72" {...field} value={field.value ?? ""} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="temperature" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">Temperatura (°C)</FormLabel>
                                <FormControl><Input type="number" step="0.1" placeholder="36.5" {...field} value={field.value ?? ""} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="oxygenSat" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">SpO2 (%)</FormLabel>
                                <FormControl><Input type="number" placeholder="97" {...field} value={field.value ?? ""} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="weight" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">Peso (kg)</FormLabel>
                                <FormControl><Input type="number" step="0.1" placeholder="65.0" {...field} value={field.value ?? ""} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="glucoseLevel" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">Glicemia (mg/dL)</FormLabel>
                                <FormControl><Input type="number" placeholder="100" {...field} value={field.value ?? ""} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={evolutionForm.control} name="mood" render={({ field }) => (
                              <FormItem>
                                <FormLabel className="text-xs">Humor</FormLabel>
                                <Select onValueChange={field.onChange} value={field.value ?? ""}>
                                  <FormControl><SelectTrigger><SelectValue placeholder="Selecionar" /></SelectTrigger></FormControl>
                                  <SelectContent>
                                    {Object.entries(MOOD_MAP).map(([val, label]) => (
                                      <SelectItem key={val} value={val}>{label}</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </FormItem>
                            )} />
                          </div>
                        </div>

                        <FormField control={evolutionForm.control} name="visibility" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Visibilidade</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                              <FormControl><SelectTrigger data-testid="select-visibility"><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                <SelectItem value="internal">Interno (apenas equipe)</SelectItem>
                                <SelectItem value="shared">Compartilhar com familiar</SelectItem>
                              </SelectContent>
                            </Select>
                          </FormItem>
                        )} />

                        <div className="flex justify-end gap-2">
                          <Button type="button" variant="outline" onClick={() => setEvolutionOpen(false)}>Cancelar</Button>
                          <Button type="submit" disabled={createRecord.isPending}>
                            {createRecord.isPending ? "Salvando..." : "Salvar Registro"}
                          </Button>
                        </div>
                      </form>
                    </Form>
                  </DialogContent>
            </Dialog>

            {/* EVOLUTION TAB */}
            <TabsContent value="evolution" className="mt-0">
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
                <TabPanelHeader
                  title="Evolução clínica"
                  subtitle="Registros diários, anotações e sinais vitais"
                  count={records.length}
                  actions={
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-8 gap-1.5 rounded-lg"
                        onClick={printEvolutionReport}
                        disabled={!resident}
                        data-testid="button-print-evolution-report"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        Relatório
                      </Button>
                      <Button
                        size="sm"
                        className="h-8 gap-1.5 rounded-lg"
                        data-testid="button-add-evolution"
                        disabled={!canEditProntuario}
                        onClick={() => setEvolutionOpen(true)}
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Nova
                      </Button>
                    </>
                  }
                />
                {records.length === 0 ? (
                  <ProntuarioEmpty
                    icon={FileText}
                    title="Nenhum registro no prontuário"
                    text='Clique em "Nova" para adicionar a primeira evolução.'
                  />
                ) : (
                  <div className="divide-y divide-border/50">
                    {records.map((record: any) => {
                      const typeInfo = TYPE_MAP[record.type as keyof typeof TYPE_MAP] ?? { label: record.type, color: "#888" };
                      const dailyChecklist = parseDailyChecklist(record.dailyChecklist);
                      const completedChecklistItems = DAILY_CHECKLIST_OPTIONS.filter((option) => dailyChecklist[option.key]);
                      const professionalName = record.staffName
                        ?? activeStaffMembers.find((member: any) => member.id === record.staffId)?.name;
                      return (
                        <div key={record.id} className="px-3 py-3.5 transition-colors hover:bg-muted/20 sm:px-4" data-testid={`record-${record.id}`}>
                          <div className="flex items-start gap-3">
                            <div
                              className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                              style={{ background: `${typeInfo.color}16` }}
                            >
                              <Activity className="h-3.5 w-3.5" style={{ color: typeInfo.color }} />
                            </div>
                            <div className="min-w-0 flex-1 space-y-2">
                              <div className="flex flex-wrap items-start justify-between gap-2">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Badge
                                      variant="outline"
                                      className="h-5 rounded-md px-1.5 text-[10px] font-medium"
                                      style={{ background: `${typeInfo.color}12`, color: typeInfo.color, borderColor: `${typeInfo.color}30` }}
                                    >
                                      {typeInfo.label}
                                    </Badge>
                                    {record.visibility === "shared" ? (
                                      <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600">
                                        <Eye className="h-3 w-3" />Compartilhado
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                                        <Lock className="h-3 w-3" />Interno
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-muted-foreground">
                                    {format(new Date(record.date + "T00:00:00"), "dd/MM/yyyy", { locale: ptBR })}
                                    {record.title ? ` · ${record.title}` : ""}
                                    {professionalName ? ` · ${professionalName}` : ""}
                                  </p>
                                </div>
                                <button
                                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                  disabled={deleteRecord.isPending}
                                  onClick={() => {
                                    confirm({
                                      title: "Excluir registro",
                                      description: "Excluir este registro do prontuário? Esta ação não pode ser desfeita.",
                                      confirmText: "Excluir",
                                      pendingText: "Excluindo...",
                                      variant: "destructive",
                                      onConfirm: () => deleteRecord.mutateAsync(record.id),
                                    });
                                  }}
                                  data-testid={`button-delete-record-${record.id}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              {(record.bloodPressure || record.heartRate || record.temperature || record.oxygenSat || record.glucoseLevel || record.mood) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {record.bloodPressure && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-rose-100 bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700">
                                      <Heart className="h-3 w-3" />{record.bloodPressure}
                                    </span>
                                  )}
                                  {record.heartRate && (
                                    <span className="rounded-md border border-rose-100 bg-rose-50 px-1.5 py-0.5 text-[11px] text-rose-700">
                                      {record.heartRate} bpm
                                    </span>
                                  )}
                                  {record.temperature && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-amber-100 bg-amber-50 px-1.5 py-0.5 text-[11px] text-amber-700">
                                      <Thermometer className="h-3 w-3" />{record.temperature}°C
                                    </span>
                                  )}
                                  {record.oxygenSat && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-100 bg-sky-50 px-1.5 py-0.5 text-[11px] text-sky-700">
                                      <Wind className="h-3 w-3" />{record.oxygenSat}%
                                    </span>
                                  )}
                                  {record.glucoseLevel && (
                                    <span className="rounded-md border border-emerald-100 bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">
                                      Glicemia {record.glucoseLevel}
                                    </span>
                                  )}
                                  {record.mood && (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                                      <Smile className="h-3 w-3" />{MOOD_MAP[record.mood] ?? record.mood}
                                    </span>
                                  )}
                                </div>
                              )}

                              {completedChecklistItems.length > 0 && (
                                <div className="flex flex-wrap gap-1.5">
                                  {completedChecklistItems.map((item) => (
                                    <span key={item.key} className="rounded-md border border-emerald-100 bg-emerald-50 px-1.5 py-0.5 text-[11px] text-emerald-700">
                                      {item.label}
                                    </span>
                                  ))}
                                </div>
                              )}

                              <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{record.content}</p>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            {/* DIAGNOSES TAB */}
            <TabsContent value="diagnoses" className="mt-0">
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
                <TabPanelHeader
                  title="Diagnósticos"
                  subtitle="Comorbidades e diagnósticos clínicos"
                  count={comorbidities.length}
                  actions={
                    <Dialog open={comorbidityOpen} onOpenChange={setComorbidityOpen}>
                      <DialogTrigger asChild>
                        <Button size="sm" className="h-8 gap-1.5 rounded-lg" data-testid="button-add-comorbidity" disabled={!canEditProntuario}>
                          <Plus className="h-3.5 w-3.5" />
                          Adicionar
                        </Button>
                      </DialogTrigger>
                      <DialogContent className="max-w-lg">
                        <DialogHeader>
                          <DialogTitle>Novo Diagnóstico / Comorbidade</DialogTitle>
                        </DialogHeader>
                        <Form {...comorbidityForm}>
                          <form onSubmit={comorbidityForm.handleSubmit((d) => createComorbidity.mutate(d))} className="space-y-4">
                            <FormField control={comorbidityForm.control} name="name" render={({ field }) => (
                              <FormItem>
                                <FormLabel>Nome do Diagnóstico *</FormLabel>
                                <FormControl><Input placeholder="Ex: Hipertensão Arterial Sistêmica" {...field} data-testid="input-comorbidity-name" /></FormControl>
                                <FormMessage />
                              </FormItem>
                            )} />
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                              <FormField control={comorbidityForm.control} name="icd10" render={({ field }) => (
                                <FormItem>
                                  <FormLabel>CID-10</FormLabel>
                                  <FormControl><Input placeholder="Ex: I10" {...field} /></FormControl>
                                </FormItem>
                              )} />
                              <FormField control={comorbidityForm.control} name="severity" render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Gravidade</FormLabel>
                                  <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>
                                      <SelectItem value="mild">Leve</SelectItem>
                                      <SelectItem value="moderate">Moderada</SelectItem>
                                      <SelectItem value="severe">Grave</SelectItem>
                                    </SelectContent>
                                  </Select>
                                </FormItem>
                              )} />
                            </div>
                            <FormField control={comorbidityForm.control} name="diagnosedAt" render={({ field }) => (
                              <FormItem>
                                <FormLabel>Data do Diagnóstico</FormLabel>
                                <FormControl><Input type="date" {...field} /></FormControl>
                              </FormItem>
                            )} />
                            <FormField control={comorbidityForm.control} name="notes" render={({ field }) => (
                              <FormItem>
                                <FormLabel>Observações</FormLabel>
                                <FormControl><Textarea rows={2} {...field} /></FormControl>
                              </FormItem>
                            )} />
                            <div className="flex justify-end gap-2">
                              <Button type="button" variant="outline" onClick={() => setComorbidityOpen(false)}>Cancelar</Button>
                              <Button type="submit" disabled={createComorbidity.isPending}>Salvar</Button>
                            </div>
                          </form>
                        </Form>
                      </DialogContent>
                    </Dialog>
                  }
                />

                {comorbidities.length === 0 ? (
                  <ProntuarioEmpty
                    icon={Stethoscope}
                    title="Nenhum diagnóstico registrado"
                    text="Adicione comorbidades e diagnósticos clínicos do paciente."
                  />
                ) : (
                  <div className="divide-y divide-border/50">
                    {comorbidities.map((c: any) => {
                      const sev = SEVERITY_MAP[c.severity as keyof typeof SEVERITY_MAP] ?? { label: c.severity, color: "#888" };
                      return (
                        <div key={c.id} className="flex items-start gap-3 px-3 py-3 transition-colors hover:bg-muted/20 sm:px-4" data-testid={`comorbidity-${c.id}`}>
                          <div
                            className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                            style={{ background: `${sev.color}16` }}
                          >
                            <Stethoscope className="h-3.5 w-3.5" style={{ color: sev.color }} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <p className="text-sm font-medium text-foreground">{c.name}</p>
                              <Badge
                                variant="outline"
                                className="h-5 rounded-md px-1.5 text-[10px]"
                                style={{ background: `${sev.color}12`, color: sev.color, borderColor: `${sev.color}30` }}
                              >
                                {sev.label}
                              </Badge>
                            </div>
                            <p className="mt-0.5 text-[11px] text-muted-foreground">
                              {[
                                c.icd10 ? `CID-10 ${c.icd10}` : null,
                                c.diagnosedAt ? format(new Date(c.diagnosedAt + "T00:00:00"), "dd/MM/yyyy", { locale: ptBR }) : null,
                              ].filter(Boolean).join(" · ") || "Sem detalhes adicionais"}
                            </p>
                            {c.notes ? <p className="mt-1 text-xs text-muted-foreground">{c.notes}</p> : null}
                          </div>
                          <button
                            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                            disabled={deleteComorbidity.isPending}
                            onClick={() => {
                              confirm({
                                title: "Excluir diagnóstico",
                                description: `Excluir diagnóstico "${c.name}"?`,
                                confirmText: "Excluir",
                                pendingText: "Excluindo...",
                                variant: "destructive",
                                onConfirm: () => deleteComorbidity.mutateAsync(c.id),
                              });
                            }}
                            data-testid={`button-delete-comorbidity-${c.id}`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="medications" className="mt-0">
              <ResidentMedicationSection
                residentId={selectedResident}
                canEdit={canEditProntuario}
                initialTab={medicationInitialTab}
                focusMedicationId={focusedMedicationId}
                focusScheduledFor={focusedMedicationScheduledFor}
              />
            </TabsContent>

            <TabsContent value="occurrences" className="mt-0">
              <ResidentOccurrenceSection
                residentId={selectedResident}
                canEdit={canEditProntuario}
              />
            </TabsContent>

            {/* FAMILY TAB */}
            <TabsContent value="family" className="mt-0">
              <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
                <TabPanelHeader
                  title="Familiares"
                  subtitle="Contatos, responsáveis e acesso ao portal"
                  count={family.length}
                  actions={
                <Dialog open={familyOpen} onOpenChange={(open) => {
                  setFamilyOpen(open);
                  if (!open) { setEditingFamily(null); setShowPortalPassword(false); familyForm.reset({ isPrimary: false, name: "", relationship: "", phone: "", portalAccess: false, portalUsername: "", portalPassword: "" }); }
                }}>
                  <DialogTrigger asChild>
                    <Button size="sm" className="h-8 gap-1.5 rounded-lg" data-testid="button-add-family" disabled={!canEditProntuario}>
                      <Plus className="h-3.5 w-3.5" />
                      Adicionar
                    </Button>
                  </DialogTrigger>
                  <DialogContent className="max-w-lg">
                    <DialogHeader>
                      <DialogTitle>{editingFamily ? "Editar Familiar / Responsável" : "Cadastrar Familiar / Responsável"}</DialogTitle>
                    </DialogHeader>
                    <Form {...familyForm}>
                      <form onSubmit={familyForm.handleSubmit((d) => {
                        if (editingFamily) updateFamily.mutate({ id: editingFamily.id, data: d });
                        else createFamily.mutate(d);
                      })} className="space-y-4">
                        <FormField control={familyForm.control} name="name" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Nome Completo *</FormLabel>
                            <FormControl><Input placeholder="Nome do familiar" {...field} data-testid="input-family-name" /></FormControl>
                            <FormMessage />
                          </FormItem>
                        )} />
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FormField control={familyForm.control} name="relationship" render={({ field }) => (
                            <FormItem>
                              <FormLabel>Parentesco *</FormLabel>
                              <FormControl><Input placeholder="Ex: Filho, Filha, Cônjuge" {...field} /></FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />
                          <FormField control={familyForm.control} name="phone" render={({ field }) => (
                            <FormItem>
                              <FormLabel>Telefone *</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="(11) 9xxxx-xxxx"
                                  maxLength={15}
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) => field.onChange(maskPhoneBR(e.target.value))}
                                />
                              </FormControl>
                              <FormMessage />
                            </FormItem>
                          )} />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <FormField control={familyForm.control} name="phone2" render={({ field }) => (
                            <FormItem>
                              <FormLabel>Telefone 2</FormLabel>
                              <FormControl>
                                <Input
                                  placeholder="Alternativo"
                                  maxLength={15}
                                  {...field}
                                  value={field.value ?? ""}
                                  onChange={(e) => field.onChange(maskPhoneBR(e.target.value))}
                                />
                              </FormControl>
                            </FormItem>
                          )} />
                          <FormField control={familyForm.control} name="email" render={({ field }) => (
                            <FormItem>
                              <FormLabel>E-mail</FormLabel>
                              <FormControl><Input type="email" {...field} /></FormControl>
                            </FormItem>
                          )} />
                        </div>
                        <FormField control={familyForm.control} name="cpf" render={({ field }) => (
                          <FormItem>
                            <FormLabel>CPF</FormLabel>
                            <FormControl>
                              <Input
                                placeholder="000.000.000-00"
                                maxLength={14}
                                {...field}
                                value={field.value ?? ""}
                                onChange={(e) => field.onChange(maskCpf(e.target.value))}
                              />
                            </FormControl>
                          </FormItem>
                        )} />
                        <FormField control={familyForm.control} name="address" render={({ field }) => (
                          <FormItem>
                            <FormLabel>Endereço</FormLabel>
                            <FormControl><Input {...field} /></FormControl>
                          </FormItem>
                        )} />

                        {/* Portal access section */}
                        <div className="border border-border/60 rounded-xl p-4 space-y-3" style={{ background: "rgba(34,211,238,0.04)" }}>
                          <FormField control={familyForm.control} name="portalAccess" render={({ field }) => (
                            <FormItem>
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <Globe className="h-4 w-4" style={{ color: "#22D3EE" }} />
                                  <FormLabel className="text-sm font-semibold cursor-pointer" style={{ color: "#22D3EE" }}>
                                    Acesso ao Portal da Família
                                  </FormLabel>
                                </div>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={field.value}
                                  onClick={() => field.onChange(!field.value)}
                                  className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors"
                                  style={{ background: field.value ? "#22D3EE" : "#e2e8f0" }}
                                  data-testid="toggle-portal-access"
                                >
                                  <span
                                    className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-lg transition-transform"
                                    style={{ transform: field.value ? "translateX(20px)" : "translateX(0)" }}
                                  />
                                </button>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                Ao ativar, o familiar poderá acessar o portal em <strong>/portal</strong> para acompanhar o paciente.
                              </p>
                            </FormItem>
                          )} />

                          {portalAccessValue && (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              <FormField control={familyForm.control} name="portalUsername" render={({ field }) => (
                                <FormItem>
                                  <FormLabel className="text-xs">Usuário de acesso</FormLabel>
                                  <FormControl>
                                    <Input placeholder="Opcional" {...field} data-testid="input-portal-username" />
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )} />
                              <FormField control={familyForm.control} name="portalPassword" render={({ field }) => (
                                <FormItem>
                                  <FormLabel className="text-xs">Senha {editingFamily ? "" : "*"}</FormLabel>
                                  <FormControl>
                                    <div className="relative">
                                      <Input
                                        type={showPortalPassword ? "text" : "password"}
                                        placeholder={editingFamily ? "••••  (deixe em branco para manter)" : "mín. 4 caracteres"}
                                        {...field}
                                        data-testid="input-portal-password"
                                      />
                                      <button
                                        type="button"
                                        onClick={() => setShowPortalPassword(!showPortalPassword)}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                                      >
                                        {showPortalPassword ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                                      </button>
                                    </div>
                                  </FormControl>
                                  <FormMessage />
                                </FormItem>
                              )} />
                            </div>
                          )}
                        </div>

                        <div className="flex justify-end gap-2">
                          <Button type="button" variant="outline" onClick={() => { setFamilyOpen(false); setEditingFamily(null); }}>Cancelar</Button>
                          <Button type="submit" disabled={createFamily.isPending || updateFamily.isPending}>
                            {editingFamily ? "Salvar alterações" : "Cadastrar"}
                          </Button>
                        </div>
                      </form>
                    </Form>
                  </DialogContent>
                </Dialog>
                  }
                />

                {family.length === 0 ? (
                  <ProntuarioEmpty
                    icon={Users2}
                    title="Nenhum familiar cadastrado"
                    text="Cadastre contatos e responsáveis pelo paciente."
                  />
                ) : (
                  <div className="divide-y divide-border/50">
                    {family.map((f: any) => (
                      <div key={f.id} className="px-3 py-3 transition-colors hover:bg-muted/20 sm:px-4" data-testid={`family-${f.id}`}>
                        <div className="flex items-start gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-sm font-semibold text-white"
                            style={{ background: f.isPrimary ? "linear-gradient(135deg, #1F6FEB, #22D3EE)" : "#94A3B8" }}
                          >
                            {f.name.charAt(0)}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="truncate text-sm font-medium text-foreground">{f.name}</p>
                                  {f.isPrimary ? (
                                    <Badge className="h-5 rounded-md px-1.5 text-[10px]">Principal</Badge>
                                  ) : null}
                                </div>
                                <p className="text-[11px] text-muted-foreground">{f.relationship}</p>
                              </div>
                              <div className="flex items-center gap-0.5">
                                <button
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-cyan-50 hover:text-cyan-700 disabled:opacity-50"
                                  disabled={generateFamilyInvite.isPending}
                                  onClick={() => generateFamilyInvite.mutate({ family: f })}
                                  data-testid={`button-copy-family-invite-${f.id}`}
                                  title="Copiar convite"
                                >
                                  <Link2 className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-50"
                                  disabled={generateFamilyInvite.isPending || !digitsOnly(f.phone)}
                                  onClick={() => generateFamilyInvite.mutate({ family: f, openWhatsapp: true })}
                                  data-testid={`button-whatsapp-family-invite-${f.id}`}
                                  title="Enviar convite pelo WhatsApp"
                                >
                                  <MessageCircle className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                                  onClick={() => {
                                    setEditingFamily(f);
                                    familyForm.reset({
                                      name: f.name,
                                      relationship: f.relationship,
                                      phone: maskPhoneBR(f.phone),
                                      phone2: f.phone2 ? maskPhoneBR(f.phone2) : "",
                                      email: f.email ?? "",
                                      cpf: f.cpf ? maskCpf(f.cpf) : "",
                                      address: f.address ?? "",
                                      isPrimary: f.isPrimary ?? false,
                                      portalAccess: f.portalAccess ?? false,
                                      portalUsername: f.portalUsername ?? "",
                                      portalPassword: "",
                                    });
                                    setFamilyOpen(true);
                                  }}
                                  data-testid={`button-edit-family-${f.id}`}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                                  disabled={deleteFamily.isPending}
                                  onClick={() => {
                                    confirm({
                                      title: "Remover familiar",
                                      description: `Remover "${f.name}" dos familiares? ${f.portalAccess ? "O acesso ao portal desta pessoa também será removido." : ""}`,
                                      confirmText: "Remover",
                                      pendingText: "Removendo...",
                                      variant: "destructive",
                                      onConfirm: () => deleteFamily.mutateAsync(f.id),
                                    });
                                  }}
                                  data-testid={`button-delete-family-${f.id}`}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Phone className="h-3 w-3" />
                                {maskPhoneBR(f.phone)}
                              </span>
                              {f.phone2 ? (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="h-3 w-3" />
                                  {maskPhoneBR(f.phone2)}
                                </span>
                              ) : null}
                              {f.email ? (
                                <span className="inline-flex items-center gap-1">
                                  <Mail className="h-3 w-3" />
                                  {f.email}
                                </span>
                              ) : null}
                            </div>

                            {(f.portalAccess || f.portalInviteExpiresAt) && (
                              <div className="inline-flex w-fit items-center gap-1.5 rounded-md border border-cyan-200/70 bg-cyan-50 px-1.5 py-0.5 text-[11px] font-medium text-cyan-700">
                                <Globe className="h-3 w-3" />
                                {f.portalAccess
                                  ? `Portal ativo${f.portalUsername ? ` · @${f.portalUsername}` : ""}`
                                  : "Convite pendente"}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </TabsContent>
          </Tabs>
          )}
        </>
      )}
      {confirmDialog}
    </div>
  );
}
