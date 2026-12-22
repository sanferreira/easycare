import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Briefcase,
  CalendarDays,
  Check,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  DollarSign,
  FileText,
  KanbanSquare,
  LayoutDashboard,
  Layers,
  Pill,
  Plus,
  RotateCcw,
  Save,
  Shield,
  SlidersHorizontal,
  Trash2,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import {
  DEFAULT_ENVIRONMENT_SETTINGS,
  SHIFT_ASSIGNMENT_TYPE_VALUES,
  MODULE_ROUTE_VALUES,
  getShiftProfileRule,
  normalizeEnvironmentSettings,
  type EnvironmentSettings,
  type ModuleRoute,
  type ShiftAssignmentType,
} from "@shared/environment";
import { useAuth } from "@/hooks/use-auth";
import { useEnvironmentSettings, useUpdateEnvironmentSettings } from "@/hooks/use-environment-settings";
import { ROLE_LABELS, canEditRoute } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { cn } from "@/lib/utils";

const MODULE_LABELS: Record<ModuleRoute, string> = {
  "/": "Dashboard",
  "/residents": "Pacientes",
  "/prontuario": "Prontuário",
  "/farmacia": "Farmácia",
  "/staff": "Equipe",
  "/escalas": "Escalas",
  "/ponto-eletronico": "Ponto eletrônico",
  "/occurrences": "Ocorrências",
  "/financeiro": "Financeiro",
  "/planos": "Planos de serviço",
  "/processos": "Seleção",
  "/agenda": "Agenda",
  "/crm": "CRM",
  "/environment": "Ambiente",
  "/audit": "Auditoria",
};

const MODULE_ICONS: Record<ModuleRoute, LucideIcon> = {
  "/": LayoutDashboard,
  "/residents": Users,
  "/prontuario": FileText,
  "/farmacia": Pill,
  "/staff": UserCheck,
  "/escalas": CalendarDays,
  "/ponto-eletronico": Clock3,
  "/occurrences": AlertTriangle,
  "/financeiro": DollarSign,
  "/planos": Layers,
  "/processos": ClipboardCheck,
  "/agenda": CalendarDays,
  "/crm": KanbanSquare,
  "/environment": SlidersHorizontal,
  "/audit": ClipboardList,
};

const SHIFT_TYPE_LABELS: Record<ShiftAssignmentType, string> = {
  "12h_manha": "12h Manhã",
  "12h_noite": "12h Noite",
  "24h": "24h",
  avulso: "Avulso",
};

function toSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function parseRuleNumberInput(value: string): number | null {
  const normalized = value.trim().replace(",", ".");
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

function profileLabel(value: string): string {
  const normalized = value.trim().toLowerCase();
  if (normalized === "flexivel") return "Flexível";
  if (normalized === "12x36") return "12x36";
  if (normalized === "comercial") return "Comercial";
  return value;
}

function roleLabel(value: string): string {
  return value
    .split("_")
    .map((part) => (part ? part[0].toUpperCase() + part.slice(1) : part))
    .join(" ");
}

function sortRouteMap(routeMap: EnvironmentSettings["roleRoutes"]): EnvironmentSettings["roleRoutes"] {
  const sortedRoles = Object.keys(routeMap).sort((left, right) => left.localeCompare(right));
  const result: EnvironmentSettings["roleRoutes"] = {};
  for (const role of sortedRoles) {
    result[role] = Array.from(new Set(routeMap[role])) as ModuleRoute[];
  }
  return result;
}

function buildInitialDraft(settings?: EnvironmentSettings): EnvironmentSettings {
  return normalizeEnvironmentSettings(settings ?? DEFAULT_ENVIRONMENT_SETTINGS);
}

function countRoleAccess(draft: EnvironmentSettings, role: string) {
  const view = draft.roleRoutes[role]?.length ?? 0;
  const edit = draft.roleEditRoutes[role]?.length ?? 0;
  return { view, edit };
}

export default function EnvironmentSettingsPage() {
  const { user } = useAuth();
  const { data: settings, isLoading } = useEnvironmentSettings();
  const updateMutation = useUpdateEnvironmentSettings();
  const [draft, setDraft] = useState<EnvironmentSettings>(buildInitialDraft());
  const [newRoleLabel, setNewRoleLabel] = useState("");
  const [newShiftProfile, setNewShiftProfile] = useState("");
  const [selectedRole, setSelectedRole] = useState<string>("admin");
  const [activeTab, setActiveTab] = useState("permissoes");

  useEffect(() => {
    if (settings) setDraft(buildInitialDraft(settings));
  }, [settings]);

  const roleKeys = useMemo(
    () =>
      Array.from(
        new Set([...Object.keys(draft.roleRoutes), ...Object.keys(draft.roleEditRoutes)]),
      ).sort((left, right) => left.localeCompare(right)),
    [draft.roleRoutes, draft.roleEditRoutes],
  );

  const roleLabelMap = useMemo(
    () => new Map(draft.availableStaffRoles.map((option) => [option.value, option.label] as const)),
    [draft.availableStaffRoles],
  );

  const displayRoleName = (role: string) =>
    ROLE_LABELS[role] ?? roleLabelMap.get(role) ?? roleLabel(role);

  useEffect(() => {
    if (!roleKeys.length) return;
    if (!roleKeys.includes(selectedRole)) {
      setSelectedRole(roleKeys[0]);
    }
  }, [roleKeys, selectedRole]);

  const shiftProfiles = useMemo(() => {
    const all = new Set<string>([
      ...draft.shiftProfiles.available,
      ...draft.shiftProfiles.scheduleConfigurable,
      ...Object.keys(draft.shiftProfiles.rules ?? {}),
    ]);
    return Array.from(all).sort((left, right) => left.localeCompare(right));
  }, [draft.shiftProfiles.available, draft.shiftProfiles.scheduleConfigurable, draft.shiftProfiles.rules]);

  const canEditEnvironment = useMemo(
    () =>
      user?.isSuperAdmin ||
      canEditRoute(user?.role, "/environment", settings?.roleRoutes, settings?.roleEditRoutes),
    [user?.isSuperAdmin, user?.role, settings?.roleRoutes, settings?.roleEditRoutes],
  );

  const isDirty = useMemo(() => {
    if (!settings) return false;
    return JSON.stringify(normalizeEnvironmentSettings(draft)) !== JSON.stringify(normalizeEnvironmentSettings(settings));
  }, [draft, settings]);

  const selectedAccess = useMemo(() => countRoleAccess(draft, selectedRole), [draft, selectedRole]);

  const environmentKpis = useMemo(() => {
    const activeShiftProfiles = draft.shiftProfiles.available.length;
    const modulesCount = MODULE_ROUTE_VALUES.length;
    return {
      roles: roleKeys.length,
      modules: modulesCount,
      cargos: draft.availableStaffRoles.length,
      jornadas: activeShiftProfiles,
    };
  }, [draft.availableStaffRoles.length, draft.shiftProfiles.available.length, roleKeys.length]);

  const toggleModuleViewPermission = (role: string, route: ModuleRoute, checked: boolean) => {
    setDraft((current) => {
      const currentViewRoutes = current.roleRoutes[role] ?? [];
      const currentEditRoutes = current.roleEditRoutes[role] ?? [];
      const nextViewRoutes = checked
        ? Array.from(new Set([...currentViewRoutes, route]))
        : currentViewRoutes.filter((item) => item !== route);
      const nextEditRoutes = checked
        ? currentEditRoutes
        : currentEditRoutes.filter((item) => item !== route);
      return {
        ...current,
        roleRoutes: sortRouteMap({
          ...current.roleRoutes,
          [role]: nextViewRoutes,
        }),
        roleEditRoutes: sortRouteMap({
          ...current.roleEditRoutes,
          [role]: nextEditRoutes,
        }),
      };
    });
  };

  const toggleModuleEditPermission = (role: string, route: ModuleRoute, checked: boolean) => {
    setDraft((current) => {
      const currentViewRoutes = current.roleRoutes[role] ?? [];
      const currentEditRoutes = current.roleEditRoutes[role] ?? [];
      const nextEditRoutes = checked
        ? Array.from(new Set([...currentEditRoutes, route]))
        : currentEditRoutes.filter((item) => item !== route);
      const nextViewRoutes = checked
        ? Array.from(new Set([...currentViewRoutes, route]))
        : currentViewRoutes;
      return {
        ...current,
        roleRoutes: sortRouteMap({
          ...current.roleRoutes,
          [role]: nextViewRoutes,
        }),
        roleEditRoutes: sortRouteMap({
          ...current.roleEditRoutes,
          [role]: nextEditRoutes,
        }),
      };
    });
  };

  const setAllModuleAccess = (role: string, mode: "view" | "edit" | "none") => {
    setDraft((current) => {
      if (mode === "none") {
        return {
          ...current,
          roleRoutes: sortRouteMap({ ...current.roleRoutes, [role]: [] }),
          roleEditRoutes: sortRouteMap({ ...current.roleEditRoutes, [role]: [] }),
        };
      }
      if (mode === "view") {
        return {
          ...current,
          roleRoutes: sortRouteMap({
            ...current.roleRoutes,
            [role]: [...MODULE_ROUTE_VALUES],
          }),
          roleEditRoutes: sortRouteMap({
            ...current.roleEditRoutes,
            [role]: [],
          }),
        };
      }
      return {
        ...current,
        roleRoutes: sortRouteMap({
          ...current.roleRoutes,
          [role]: [...MODULE_ROUTE_VALUES],
        }),
        roleEditRoutes: sortRouteMap({
          ...current.roleEditRoutes,
          [role]: [...MODULE_ROUTE_VALUES],
        }),
      };
    });
  };

  const updateRoleOption = (index: number, key: "label" | "value", value: string) => {
    setDraft((current) => {
      const next = [...current.availableStaffRoles];
      const currentItem = next[index];
      if (!currentItem) return current;
      const nextValue = key === "value" ? toSlug(value) : currentItem.value;
      const nextLabel = key === "label" ? value : currentItem.label;
      if (!nextValue) return current;
      if (
        next.some(
          (option, currentIndex) =>
            currentIndex !== index && option.value.toLowerCase() === nextValue.toLowerCase(),
        )
      ) {
        return current;
      }
      next[index] = {
        value: nextValue,
        label: nextLabel,
      };

      const nextRoleRoutes = { ...current.roleRoutes };
      const nextRoleEditRoutes = { ...current.roleEditRoutes };
      if (currentItem.value !== nextValue) {
        const previousRoutes = nextRoleRoutes[currentItem.value];
        const previousEditRoutes = nextRoleEditRoutes[currentItem.value];
        delete nextRoleRoutes[currentItem.value];
        delete nextRoleEditRoutes[currentItem.value];
        if (!nextRoleRoutes[nextValue]) {
          nextRoleRoutes[nextValue] = previousRoutes ?? ["/"];
        }
        if (!nextRoleEditRoutes[nextValue]) {
          nextRoleEditRoutes[nextValue] = previousEditRoutes ?? nextRoleRoutes[nextValue] ?? ["/"];
        }
      } else if (!nextRoleRoutes[nextValue]) {
        nextRoleRoutes[nextValue] = ["/"];
      } else if (!nextRoleEditRoutes[nextValue]) {
        nextRoleEditRoutes[nextValue] = [...nextRoleRoutes[nextValue]];
      }

      return {
        ...current,
        roleRoutes: sortRouteMap(nextRoleRoutes),
        roleEditRoutes: sortRouteMap(nextRoleEditRoutes),
        availableStaffRoles: next,
      };
    });
  };

  const addRoleOption = () => {
    const label = newRoleLabel.trim();
    const value = toSlug(label);
    if (!label || !value) return;
    setDraft((current) => {
      const alreadyExistsInStaff = current.availableStaffRoles.some((option) => option.value === value);
      const alreadyExistsInRoutes = Boolean(current.roleRoutes[value]);
      const alreadyExistsInEditRoutes = Boolean(current.roleEditRoutes[value]);
      if (alreadyExistsInStaff && alreadyExistsInRoutes && alreadyExistsInEditRoutes) return current;
      const defaultRoutes = current.roleRoutes[value] ?? ["/"];
      return {
        ...current,
        roleRoutes: sortRouteMap({
          ...current.roleRoutes,
          [value]: defaultRoutes,
        }),
        roleEditRoutes: sortRouteMap({
          ...current.roleEditRoutes,
          [value]: alreadyExistsInEditRoutes ? (current.roleEditRoutes[value] ?? defaultRoutes) : defaultRoutes,
        }),
        availableStaffRoles: alreadyExistsInStaff
          ? current.availableStaffRoles
          : [...current.availableStaffRoles, { value, label }],
      };
    });
    setSelectedRole(value);
    setActiveTab("permissoes");
    setNewRoleLabel("");
  };

  const removeRoleOption = (index: number) => {
    setDraft((current) => {
      const currentOption = current.availableStaffRoles[index];
      if (!currentOption) return current;
      const nextRoleRoutes = { ...current.roleRoutes };
      const nextRoleEditRoutes = { ...current.roleEditRoutes };
      delete nextRoleRoutes[currentOption.value];
      delete nextRoleEditRoutes[currentOption.value];
      return {
        ...current,
        roleRoutes: sortRouteMap(nextRoleRoutes),
        roleEditRoutes: sortRouteMap(nextRoleEditRoutes),
        availableStaffRoles: current.availableStaffRoles.filter((_, currentIndex) => currentIndex !== index),
      };
    });
  };

  const toggleShiftAvailability = (profile: string, checked: boolean) => {
    setDraft((current) => {
      const availableSet = new Set(current.shiftProfiles.available);
      const configurableSet = new Set(current.shiftProfiles.scheduleConfigurable);
      const nextRules = { ...current.shiftProfiles.rules };
      if (checked) {
        availableSet.add(profile);
        if (!nextRules[profile]) {
          nextRules[profile] = getShiftProfileRule(profile, current.shiftProfiles);
        }
      } else {
        availableSet.delete(profile);
        configurableSet.delete(profile);
        delete nextRules[profile];
      }
      return {
        ...current,
        shiftProfiles: {
          available: Array.from(availableSet),
          scheduleConfigurable: Array.from(configurableSet),
          rules: nextRules,
        },
      };
    });
  };

  const toggleShiftScheduleConfigurability = (profile: string, checked: boolean) => {
    setDraft((current) => {
      const configurableSet = new Set(current.shiftProfiles.scheduleConfigurable);
      if (checked) configurableSet.add(profile);
      else configurableSet.delete(profile);
      return {
        ...current,
        shiftProfiles: {
          ...current.shiftProfiles,
          scheduleConfigurable: Array.from(configurableSet),
          rules: current.shiftProfiles.rules,
        },
      };
    });
  };

  const updateShiftRule = (
    profile: string,
    updates: Partial<EnvironmentSettings["shiftProfiles"]["rules"][string]>,
  ) => {
    setDraft((current) => {
      const currentRule = getShiftProfileRule(profile, current.shiftProfiles);
      return {
        ...current,
        shiftProfiles: {
          ...current.shiftProfiles,
          rules: {
            ...current.shiftProfiles.rules,
            [profile]: {
              ...currentRule,
              ...updates,
            },
          },
        },
      };
    });
  };

  const toggleShiftTypeForRule = (profile: string, shiftType: ShiftAssignmentType, checked: boolean) => {
    setDraft((current) => {
      const currentRule = getShiftProfileRule(profile, current.shiftProfiles);
      const allowed = new Set(currentRule.allowedShiftTypes);
      if (checked) allowed.add(shiftType);
      else allowed.delete(shiftType);
      return {
        ...current,
        shiftProfiles: {
          ...current.shiftProfiles,
          rules: {
            ...current.shiftProfiles.rules,
            [profile]: {
              ...currentRule,
              allowedShiftTypes: Array.from(allowed),
            },
          },
        },
      };
    });
  };

  const addShiftProfile = () => {
    const value = toSlug(newShiftProfile);
    if (!value) return;
    setDraft((current) => {
      if (current.shiftProfiles.available.includes(value)) return current;
      return {
        ...current,
        shiftProfiles: {
          available: [...current.shiftProfiles.available, value],
          scheduleConfigurable: [...current.shiftProfiles.scheduleConfigurable, value],
          rules: {
            ...current.shiftProfiles.rules,
            [value]: getShiftProfileRule(value, current.shiftProfiles),
          },
        },
      };
    });
    setNewShiftProfile("");
  };

  const removeShiftProfile = (profile: string) => {
    setDraft((current) => ({
      ...current,
      shiftProfiles: {
        available: current.shiftProfiles.available.filter((item) => item !== profile),
        scheduleConfigurable: current.shiftProfiles.scheduleConfigurable.filter((item) => item !== profile),
        rules: Object.fromEntries(Object.entries(current.shiftProfiles.rules).filter(([key]) => key !== profile)),
      },
    }));
  };

  const handleSave = () => {
    if (!canEditEnvironment) return;
    updateMutation.mutate(normalizeEnvironmentSettings(draft));
  };

  const handleReset = () => {
    setDraft(buildInitialDraft(settings));
  };

  if (isLoading) {
    return (
      <div className="space-y-6 pb-24">
        <div className="h-32 animate-pulse rounded-3xl bg-muted" />
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="h-24 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
        <div className="h-80 animate-pulse rounded-2xl bg-muted" />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-28">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <SlidersHorizontal className="h-3 w-3" />
              Configuração da organização
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Ambiente
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Defina módulos por papel, cargos da equipe e regras de jornada.
            </p>
          </div>
          {isDirty ? (
            <Badge variant="secondary" className="w-fit rounded-lg px-3 py-1.5">
              Alterações não salvas
            </Badge>
          ) : (
            <Badge variant="outline" className="w-fit rounded-lg px-3 py-1.5 text-muted-foreground">
              Tudo sincronizado
            </Badge>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-[#1F6FEB] opacity-[0.07]" />
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#1F6FEB16]">
              <Shield className="h-4 w-4 text-[#1F6FEB]" />
            </div>
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Papéis</p>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {environmentKpis.roles}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">Com matriz de permissões</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-[#22D3EE] opacity-[0.07]" />
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#22D3EE16]">
              <Layers className="h-4 w-4 text-[#22D3EE]" />
            </div>
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Módulos</p>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {environmentKpis.modules}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">Rotas disponíveis no sistema</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-[#22C55E] opacity-[0.07]" />
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#22C55E16]">
              <Users className="h-4 w-4 text-[#22C55E]" />
            </div>
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Cargos</p>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {environmentKpis.cargos}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">Opções no cadastro da equipe</p>
        </div>
        <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <div className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-[#64748B] opacity-[0.07]" />
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#64748B16]">
              <Clock3 className="h-4 w-4 text-[#64748B]" />
            </div>
            <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Jornadas</p>
          </div>
          <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {environmentKpis.jornadas}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">Perfis ativos na escala</p>
        </div>
      </div>

      {!canEditEnvironment && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200/80 bg-amber-50 px-3.5 py-3 text-sm text-amber-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <p>Seu perfil está em modo de visualização neste módulo. Alterações estão bloqueadas.</p>
        </div>
      )}

      <div className={cn(!canEditEnvironment && "pointer-events-none opacity-70")}>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList className="grid h-11 w-full grid-cols-3 rounded-2xl bg-muted/50 p-1">
            <TabsTrigger value="permissoes" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm">
              <Shield className="h-3.5 w-3.5" />
              Permissões
            </TabsTrigger>
            <TabsTrigger value="cargos" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm">
              <Users className="h-3.5 w-3.5" />
              Cargos
            </TabsTrigger>
            <TabsTrigger value="jornadas" className="h-9 gap-1.5 rounded-xl text-xs sm:text-sm">
              <Clock3 className="h-3.5 w-3.5" />
              Jornadas
            </TabsTrigger>
          </TabsList>

          <TabsContent value="permissoes" className="mt-0 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
              <div className="grid min-h-[380px] grid-cols-1 lg:grid-cols-[220px_1fr]">
                <aside className="border-b border-border/70 bg-muted/20 lg:border-b-0 lg:border-r">
                  <div className="border-b border-border/70 px-3 py-2.5">
                    <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
                      Papel
                    </p>
                  </div>
                  <div className="max-h-[260px] space-y-0.5 overflow-y-auto p-1.5 lg:max-h-[520px]">
                    {roleKeys.map((role) => {
                      const access = countRoleAccess(draft, role);
                      const active = selectedRole === role;
                      return (
                        <button
                          key={role}
                          type="button"
                          onClick={() => setSelectedRole(role)}
                          className={cn(
                            "w-full rounded-lg px-2.5 py-2 text-left transition-colors",
                            active
                              ? "bg-primary text-primary-foreground shadow-sm"
                              : "text-foreground hover:bg-muted",
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-sm font-medium">{displayRoleName(role)}</span>
                            <ChevronRight className={cn("h-3.5 w-3.5 shrink-0", !active && "opacity-40")} />
                          </div>
                          <p className={cn("mt-0.5 text-[10px]", active ? "text-primary-foreground/80" : "text-muted-foreground")}>
                            {access.view} ver · {access.edit} editar
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </aside>

                <section className="flex min-w-0 flex-col">
                  <div className="flex flex-col gap-2 border-b border-border/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <h2 className="truncate text-sm font-semibold text-foreground">{displayRoleName(selectedRole)}</h2>
                      <p className="text-[11px] text-muted-foreground">
                        {selectedAccess.view} módulos visíveis · {selectedAccess.edit} com edição
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg px-2.5 text-xs" onClick={() => setAllModuleAccess(selectedRole, "edit")}>
                        Liberar tudo
                      </Button>
                      <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg px-2.5 text-xs" onClick={() => setAllModuleAccess(selectedRole, "view")}>
                        Só visualizar
                      </Button>
                      <Button type="button" size="sm" variant="ghost" className="h-8 rounded-lg px-2.5 text-xs" onClick={() => setAllModuleAccess(selectedRole, "none")}>
                        Limpar
                      </Button>
                    </div>
                  </div>

                  <div className="hidden grid-cols-[1fr_56px_56px] gap-2 border-b border-border/70 bg-muted/20 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground sm:grid">
                    <span>Módulo</span>
                    <span className="text-center">Ver</span>
                    <span className="text-center">Editar</span>
                  </div>

                  <div className="max-h-[520px] flex-1 divide-y divide-border/50 overflow-y-auto">
                    {MODULE_ROUTE_VALUES.map((route) => {
                      const canView = draft.roleRoutes[selectedRole]?.includes(route) ?? false;
                      const canEdit = draft.roleEditRoutes[selectedRole]?.includes(route) ?? false;
                      const ModuleIcon = MODULE_ICONS[route];
                      return (
                        <div
                          key={`${selectedRole}-${route}`}
                          className={cn(
                            "grid grid-cols-[1fr_auto_auto] items-center gap-2 px-3 py-1.5 transition-colors sm:grid-cols-[1fr_56px_56px]",
                            (canView || canEdit) ? "bg-primary/[0.02]" : "hover:bg-muted/20",
                          )}
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <div
                              className={cn(
                                "flex h-6 w-6 shrink-0 items-center justify-center rounded-md",
                                canEdit
                                  ? "bg-primary/10 text-primary"
                                  : canView
                                    ? "bg-[#22D3EE16] text-[#0891B2]"
                                    : "bg-muted text-muted-foreground",
                              )}
                            >
                              <ModuleIcon className="h-3.5 w-3.5" />
                            </div>
                            <p className="truncate text-sm text-foreground">{MODULE_LABELS[route]}</p>
                          </div>
                          <div className="flex items-center justify-end gap-1.5 sm:justify-center">
                            <span className="text-[10px] text-muted-foreground sm:hidden">Ver</span>
                            <Switch
                              checked={canView}
                              onCheckedChange={(next) => toggleModuleViewPermission(selectedRole, route, next)}
                            />
                          </div>
                          <div className="flex items-center justify-end gap-1.5 sm:justify-center">
                            <span className="text-[10px] text-muted-foreground sm:hidden">Editar</span>
                            <Switch
                              checked={canEdit}
                              onCheckedChange={(next) => toggleModuleEditPermission(selectedRole, route, next)}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="cargos" className="mt-0 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
              <div className="flex flex-col gap-2 border-b border-border/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">Cargos da equipe</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Nomes no cadastro de colaboradores · permissões na aba ao lado
                  </p>
                </div>
                <Badge variant="secondary" className="w-fit rounded-md text-[10px]">
                  {draft.availableStaffRoles.length}{" "}
                  {draft.availableStaffRoles.length === 1 ? "cargo" : "cargos"}
                </Badge>
              </div>

              <div className="hidden grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_120px_108px] gap-2 border-b border-border/70 bg-muted/20 px-3 py-1.5 text-[10px] font-medium uppercase tracking-[0.08em] text-muted-foreground sm:grid">
                <span>Cargo</span>
                <span>Identificador</span>
                <span>Acesso</span>
                <span className="text-right">Ações</span>
              </div>

              <div className="max-h-[480px] divide-y divide-border/50 overflow-y-auto">
                {draft.availableStaffRoles.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 px-4 py-12 text-center">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-muted text-muted-foreground">
                      <Briefcase className="h-5 w-5" />
                    </div>
                    <p className="text-sm font-medium text-foreground">Nenhum cargo cadastrado</p>
                    <p className="max-w-xs text-xs text-muted-foreground">
                      Adicione o primeiro cargo para usar no cadastro da equipe.
                    </p>
                  </div>
                ) : (
                  draft.availableStaffRoles.map((option, index) => {
                    const access = countRoleAccess(draft, option.value);
                    const initial = (option.label.trim().charAt(0) || "?").toUpperCase();
                    return (
                      <div
                        key={`${option.value}-${index}`}
                        className="grid grid-cols-1 items-center gap-2 px-3 py-2 transition-colors hover:bg-muted/20 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,0.9fr)_120px_108px] sm:gap-2"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-[11px] font-semibold text-primary">
                            {initial}
                          </div>
                          <Input
                            value={option.label}
                            onChange={(event) => updateRoleOption(index, "label", event.target.value)}
                            placeholder="Nome do cargo"
                            className="h-8 rounded-lg border-transparent bg-transparent px-2 shadow-none hover:border-border focus-visible:border-border focus-visible:bg-background"
                          />
                        </div>

                        <div className="flex items-center gap-2 px-0.5 sm:px-0">
                          <span className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground sm:hidden">
                            ID
                          </span>
                          <code className="truncate rounded-md bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground">
                            {option.value}
                          </code>
                        </div>

                        <div className="flex items-center gap-2 sm:block">
                          <span className="text-[10px] uppercase tracking-[0.08em] text-muted-foreground sm:hidden">
                            Acesso
                          </span>
                          <p className="text-xs text-muted-foreground">
                            {access.view} ver · {access.edit} editar
                          </p>
                        </div>

                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 rounded-lg px-2 text-xs"
                            onClick={() => {
                              setSelectedRole(option.value);
                              setActiveTab("permissoes");
                            }}
                          >
                            Permissões
                            <ChevronRight className="ml-0.5 h-3.5 w-3.5 opacity-60" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-lg text-muted-foreground hover:text-destructive"
                            onClick={() => removeRoleOption(index)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              <div className="flex flex-col gap-2 border-t border-border/70 bg-muted/10 px-3 py-2.5 sm:flex-row sm:items-center">
                <Input
                  value={newRoleLabel}
                  onChange={(event) => setNewRoleLabel(event.target.value)}
                  placeholder="Novo cargo (ex: Coordenador)"
                  className="h-8 rounded-lg sm:max-w-sm"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addRoleOption();
                    }
                  }}
                />
                <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg" onClick={addRoleOption}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Adicionar
                </Button>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="jornadas" className="mt-0 space-y-4">
            <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
              <div className="flex flex-col gap-2 border-b border-border/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-foreground">Perfis de jornada</h2>
                  <p className="text-[11px] text-muted-foreground">
                    Ative os perfis da escala e abra só o que precisar ajustar
                  </p>
                </div>
                <Badge variant="secondary" className="w-fit rounded-md text-[10px]">
                  {draft.shiftProfiles.available.length} ativos
                </Badge>
              </div>

              <Accordion type="multiple" className="divide-y divide-border/50">
                {shiftProfiles.map((profile) => {
                  const available = draft.shiftProfiles.available.includes(profile);
                  const scheduleConfigurable = draft.shiftProfiles.scheduleConfigurable.includes(profile);
                  const rule = getShiftProfileRule(profile, draft.shiftProfiles);
                  const hasRule = rule.enabled;

                  return (
                    <AccordionItem
                      key={profile}
                      value={profile}
                      className="border-0 px-3 data-[state=open]:bg-muted/10"
                    >
                      <AccordionTrigger className="py-2.5 hover:no-underline">
                        <div className="flex flex-wrap items-center gap-2 pr-2 text-left">
                          <span className="text-sm font-medium text-foreground">{profileLabel(profile)}</span>
                          {available ? (
                            <Badge variant="secondary" className="h-5 rounded-md px-1.5 text-[10px]">Ativo</Badge>
                          ) : (
                            <Badge variant="outline" className="h-5 rounded-md px-1.5 text-[10px]">Inativo</Badge>
                          )}
                          {hasRule && (
                            <Badge variant="outline" className="hidden h-5 rounded-md px-1.5 text-[10px] sm:inline-flex">
                              Com regra
                            </Badge>
                          )}
                        </div>
                      </AccordionTrigger>

                      <AccordionContent className="space-y-4 pb-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 px-3 py-2.5">
                          <div>
                            <p className="text-sm font-medium">Usar este perfil</p>
                            <p className="text-xs text-muted-foreground">Disponível no cadastro e nas escalas</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={available}
                              onCheckedChange={(checked) => toggleShiftAvailability(profile, checked)}
                            />
                            <Button type="button" variant="ghost" size="icon" className="rounded-lg" onClick={() => removeShiftProfile(profile)}>
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                        </div>

                        <div className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2.5">
                          <div>
                            <p className="text-sm font-medium">Agenda recorrente</p>
                            <p className="text-xs text-muted-foreground">Permite configurar escala fixa neste perfil</p>
                          </div>
                          <Switch
                            checked={scheduleConfigurable}
                            disabled={!available}
                            onCheckedChange={(checked) => toggleShiftScheduleConfigurability(profile, checked)}
                          />
                        </div>

                        <div className="space-y-3 rounded-xl border border-border/70 p-3">
                          <div className="flex items-center justify-between">
                            <div>
                              <p className="text-sm font-medium">Regra de plantão</p>
                              <p className="text-xs text-muted-foreground">
                                Limita horas, descanso e tipos permitidos
                              </p>
                            </div>
                            <Switch
                              checked={hasRule}
                              onCheckedChange={(checked) => updateShiftRule(profile, { enabled: checked })}
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                            <div>
                              <p className="mb-1 text-xs text-muted-foreground">Horas por plantão</p>
                              <Input
                                type="number"
                                min="1"
                                step="1"
                                value={rule.exactShiftHours ?? ""}
                                disabled={!hasRule}
                                className="rounded-lg"
                                onChange={(event) =>
                                  updateShiftRule(profile, {
                                    exactShiftHours: parseRuleNumberInput(event.target.value),
                                  })
                                }
                                placeholder="Ex: 12"
                              />
                            </div>
                            <div>
                              <p className="mb-1 text-xs text-muted-foreground">Descanso mínimo (horas)</p>
                              <Input
                                type="number"
                                min="1"
                                step="1"
                                value={rule.minRestHours ?? ""}
                                disabled={!hasRule}
                                className="rounded-lg"
                                onChange={(event) =>
                                  updateShiftRule(profile, {
                                    minRestHours: parseRuleNumberInput(event.target.value),
                                  })
                                }
                                placeholder="Ex: 36"
                              />
                            </div>
                          </div>

                          <div>
                            <p className="mb-2 text-xs text-muted-foreground">Tipos de plantão permitidos</p>
                            <div className="flex flex-wrap gap-2">
                              {SHIFT_ASSIGNMENT_TYPE_VALUES.map((shiftType) => {
                                const active = rule.allowedShiftTypes.includes(shiftType);
                                return (
                                  <Button
                                    key={`${profile}-${shiftType}`}
                                    type="button"
                                    size="sm"
                                    variant={active ? "default" : "outline"}
                                    className="rounded-lg"
                                    disabled={!hasRule}
                                    onClick={() => toggleShiftTypeForRule(profile, shiftType, !active)}
                                  >
                                    {active && <Check className="mr-1 h-3.5 w-3.5" />}
                                    {SHIFT_TYPE_LABELS[shiftType]}
                                  </Button>
                                );
                              })}
                            </div>
                          </div>

                          <p className="text-xs text-muted-foreground">
                            {hasRule
                              ? `Regra ativa${rule.exactShiftHours ? `: plantão de ${rule.exactShiftHours}h` : ""}${rule.minRestHours ? ` e descanso mínimo de ${rule.minRestHours}h` : ""}.`
                              : "Sem regra fixa: aceita qualquer tipo, respeitando só conflitos de horário."}
                          </p>
                        </div>
                      </AccordionContent>
                    </AccordionItem>
                  );
                })}
              </Accordion>

              <div className="flex flex-col gap-2 border-t border-border/70 bg-muted/10 px-3 py-2.5 sm:flex-row sm:items-center">
                <Input
                  value={newShiftProfile}
                  onChange={(event) => setNewShiftProfile(event.target.value)}
                  placeholder="Novo perfil (ex: parcial)"
                  className="h-8 rounded-lg sm:max-w-sm"
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addShiftProfile();
                    }
                  }}
                />
                <Button type="button" size="sm" variant="outline" className="h-8 rounded-lg" onClick={addShiftProfile}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" />
                  Adicionar
                </Button>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border/70 bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <p className="truncate text-xs text-muted-foreground sm:text-sm">
            {isDirty ? "Há alterações pendentes." : "Tudo salvo."}
          </p>
          <div className="flex shrink-0 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-lg"
              onClick={handleReset}
              disabled={updateMutation.isPending || !isDirty}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Desfazer
            </Button>
            <Button
              type="button"
              size="sm"
              className="rounded-lg shadow-lg shadow-primary/20"
              onClick={handleSave}
              disabled={updateMutation.isPending || !canEditEnvironment || !isDirty}
            >
              <Save className="mr-1.5 h-3.5 w-3.5" />
              {updateMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
