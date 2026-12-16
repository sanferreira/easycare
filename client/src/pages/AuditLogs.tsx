import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Activity, Building2, ClipboardList, Search, ShieldCheck, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

type AuditLog = {
  id: number;
  organizationId?: number | null;
  userId?: number | null;
  actorName?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  message: string;
  metadata?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  createdAt: string;
  organizationName?: string | null;
  userName?: string | null;
};

type Organization = {
  id: number;
  name: string;
};

const actionLabels: Record<string, string> = {
  login: "Login",
  logout: "Logout",
  "organization.signup": "Cadastro self-service",
  "organization.created": "Organização criada",
  "organization.updated": "Organização alterada",
  "organization.commercial_updated": "Dados comerciais",
  "organization.manual_access_released": "Liberação manual",
  "organization.trial_granted": "Trial concedido",
  "organization.trial_email_resent": "E-mail de trial reenviado",
  "organization.churned": "Churn registrado",
  "organization.plan_migrated": "Plano migrado",
  "organization.deleted": "Organização removida",
  "billing.checkout_started": "Checkout iniciado",
  "billing.portal_opened": "Portal Stripe aberto",
  "user.created": "Usuário criado",
  "user.updated": "Usuário alterado",
  "user.deleted": "Usuário removido",
  "resident.created": "Paciente criado",
  "resident.updated": "Paciente alterado",
  "resident.deleted": "Paciente removido",
  "family.created": "Familiar criado",
  "family.updated": "Familiar alterado",
  "family.deleted": "Familiar removido",
  "family.invite_created": "Convite familiar",
  "family.portal_activated": "Portal ativado",
  "family.portal_login": "Login família",
  "family.portal_logout": "Logout família",
};

const entityLabels: Record<string, string> = {
  organization: "Organização",
  user: "Usuário",
  superadmin: "Superadmin",
  resident: "Paciente",
  family_member: "Familiar",
};

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function normalize(value?: string | null) {
  return String(value ?? "")
    .toLocaleLowerCase("pt-BR")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function actionBadgeClass(action: string) {
  if (action.includes("deleted")) return "border-red-200 bg-red-50 text-red-700";
  if (action.includes("billing")) return "border-blue-200 bg-blue-50 text-blue-700";
  if (action.includes("invite")) return "border-cyan-200 bg-cyan-50 text-cyan-700";
  if (action.includes("created") || action.includes("signup")) return "border-emerald-200 bg-emerald-50 text-emerald-700";
  return "border-border/70 bg-muted/40 text-foreground";
}

export default function AuditLogs() {
  const { user } = useAuth();
  const initialOrganizationId = typeof window !== "undefined"
    ? new URLSearchParams(window.location.search).get("organizationId") ?? "all"
    : "all";
  const [search, setSearch] = useState("");
  const [organizationId, setOrganizationId] = useState(initialOrganizationId);
  const [action, setAction] = useState("all");
  const [entityType, setEntityType] = useState("all");

  const { data: organizations = [] } = useQuery<Organization[]>({
    queryKey: ["/api/organizations", "audit-filter"],
    enabled: !!user?.isSuperAdmin,
    queryFn: async () => {
      const res = await fetch("/api/organizations?includeInactive=true", { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const { data: logs = [], isLoading } = useQuery<AuditLog[]>({
    queryKey: ["/api/audit-logs", organizationId, action, entityType],
    enabled: !!user,
    queryFn: async () => {
      const params = new URLSearchParams({ limit: "200" });
      if (organizationId !== "all") params.set("organizationId", organizationId);
      if (action !== "all") params.set("action", action);
      if (entityType !== "all") params.set("entityType", entityType);
      const res = await fetch(`/api/audit-logs?${params.toString()}`, { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar auditoria");
      return res.json();
    },
    refetchInterval: 30000,
  });

  const filteredLogs = useMemo(() => {
    const normalizedSearch = normalize(search);
    if (!normalizedSearch) return logs;
    return logs.filter((log) => normalize([
      log.message,
      log.actorName,
      log.organizationName,
      log.action,
      log.entityType,
      log.ipAddress,
    ].join(" ")).includes(normalizedSearch));
  }, [logs, search]);

  const uniqueActions = useMemo(() => {
    const values = new Set(Object.keys(actionLabels));
    logs.forEach((log) => values.add(log.action));
    return Array.from(values).sort((left, right) => left.localeCompare(right, "pt-BR"));
  }, [logs]);

  const uniqueEntities = useMemo(() => {
    const values = new Set(Object.keys(entityLabels));
    logs.forEach((log) => values.add(log.entityType));
    return Array.from(values).sort((left, right) => left.localeCompare(right, "pt-BR"));
  }, [logs]);

  return (
    <div className="space-y-6 pb-8">
      <div className="relative rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        </div>
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <Sparkles className="h-3 w-3" />
              Ambiente seguro
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Auditoria
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Acompanhe acessos e alterações importantes feitas por equipe, gestores e superadmin.
            </p>
          </div>
          <div className="grid min-w-[240px] grid-cols-2 gap-3">
            <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-3 backdrop-blur-sm">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Eventos</p>
              <p
                className="mt-2 text-2xl font-semibold tracking-tight text-foreground"
                style={{ fontFamily: "var(--font-display)" }}
              >
                {filteredLogs.length}
              </p>
            </div>
            <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-3 backdrop-blur-sm">
              <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Último</p>
              <p className="mt-2 text-sm font-semibold leading-snug text-foreground">
                {formatDateTime(filteredLogs[0]?.createdAt)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-border/60 bg-card/80 p-4 shadow-sm backdrop-blur-sm">
        <div className={cn(
          "grid gap-3",
          user?.isSuperAdmin ? "lg:grid-cols-[1fr_220px_220px_220px]" : "lg:grid-cols-[1fr_220px_220px]",
        )}>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-10 rounded-xl border-border/70 pl-9"
              placeholder="Buscar mensagem, pessoa, IP ou organização"
            />
          </div>
          {user?.isSuperAdmin && (
            <Select value={organizationId} onValueChange={setOrganizationId}>
              <SelectTrigger className="h-10 rounded-xl border-border/70">
                <SelectValue placeholder="Organização" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas organizações</SelectItem>
                {organizations.map((organization) => (
                  <SelectItem key={organization.id} value={String(organization.id)}>
                    {organization.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <Select value={action} onValueChange={setAction}>
            <SelectTrigger className="h-10 rounded-xl border-border/70">
              <SelectValue placeholder="Ação" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas ações</SelectItem>
              {uniqueActions.map((item) => (
                <SelectItem key={item} value={item}>
                  {actionLabels[item] ?? item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={entityType} onValueChange={setEntityType}>
            <SelectTrigger className="h-10 rounded-xl border-border/70">
              <SelectValue placeholder="Entidade" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas entidades</SelectItem>
              {uniqueEntities.map((item) => (
                <SelectItem key={item} value={item}>
                  {entityLabels[item] ?? item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-sm">
        <div className="flex items-center gap-2 border-b border-border/60 px-4 py-3">
          <ClipboardList className="h-4 w-4 text-primary" />
          <h2 className="text-sm font-semibold text-foreground">Eventos recentes</h2>
        </div>
        <div className="p-4">
          {isLoading ? (
            <div className="space-y-2">
              {[1, 2, 3, 4].map((item) => (
                <div key={item} className="h-16 animate-pulse rounded-xl bg-muted" />
              ))}
            </div>
          ) : filteredLogs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border/70 bg-muted/20 px-6 py-16 text-center">
              <ShieldCheck className="mx-auto h-10 w-10 text-muted-foreground/40" />
              <p className="mt-3 text-sm text-muted-foreground">Nenhum evento encontrado.</p>
            </div>
          ) : (
            <div className="divide-y divide-border/60">
              {filteredLogs.map((log) => (
                <div
                  key={log.id}
                  className="grid gap-3 py-4 first:pt-1 last:pb-1 lg:grid-cols-[180px_1fr_180px] lg:items-center"
                >
                  <div>
                    <p className="text-xs font-semibold text-muted-foreground">{formatDateTime(log.createdAt)}</p>
                    {log.ipAddress && <p className="mt-1 text-[11px] text-muted-foreground/80">{log.ipAddress}</p>}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className={actionBadgeClass(log.action)}>
                        {actionLabels[log.action] ?? log.action}
                      </Badge>
                      <Badge variant="outline" className="border-border/70 bg-background text-muted-foreground">
                        {entityLabels[log.entityType] ?? log.entityType}
                        {log.entityId ? ` #${log.entityId}` : ""}
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm font-semibold text-foreground">{log.message}</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {log.actorName || log.userName || "Sistema"} {log.actorRole ? `· ${log.actorRole}` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground lg:justify-end">
                    {log.organizationName ? (
                      <>
                        <Building2 className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{log.organizationName}</span>
                      </>
                    ) : (
                      <>
                        <Activity className="h-3.5 w-3.5 shrink-0" />
                        <span>Global</span>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
