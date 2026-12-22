import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Layers, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { fetchJsonOrThrow } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";

type ServicePlan = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  hoursLabel: string | null;
  recurrence: string;
  baseValue: number | null;
  active: boolean;
  sortOrder: number;
};

type StatusFilter = "all" | "active" | "inactive";
type TypeFilter = "all" | "recorrente" | "avulso";

const emptyForm = {
  name: "",
  description: "",
  hoursLabel: "",
  recurrence: "recorrente",
  baseValue: "",
  active: true,
};

function formatMoney(value: number | null | undefined) {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return Number(value).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

function KpiCard({
  title,
  value,
  sub,
  color,
}: {
  title: string;
  value: number;
  sub: string;
  color: string;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
      <div
        className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.07]"
        style={{ background: color }}
      />
      <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</p>
      <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

export default function PlanosServico() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirmDialog();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ServicePlan | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [typeFilter, setTypeFilter] = useState<TypeFilter>("all");

  const plansQuery = useQuery<ServicePlan[]>({
    queryKey: ["/api/service-plans"],
    queryFn: () => fetchJsonOrThrow("/api/service-plans", "Erro ao carregar planos."),
  });

  const sorted = useMemo(
    () => [...(plansQuery.data ?? [])].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "pt-BR")),
    [plansQuery.data],
  );

  const kpis = useMemo(() => {
    const active = sorted.filter((plan) => plan.active !== false).length;
    const inactive = sorted.length - active;
    const recurring = sorted.filter((plan) => plan.recurrence !== "avulso").length;
    const oneOff = sorted.filter((plan) => plan.recurrence === "avulso").length;
    return { total: sorted.length, active, inactive, recurring, oneOff };
  }, [sorted]);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return sorted.filter((plan) => {
      const matchesSearch =
        query.length === 0 ||
        [plan.name, plan.code, plan.description, plan.hoursLabel]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "active" && plan.active !== false) ||
        (statusFilter === "inactive" && plan.active === false);
      const matchesType =
        typeFilter === "all" ||
        (typeFilter === "avulso" ? plan.recurrence === "avulso" : plan.recurrence !== "avulso");
      return matchesSearch && matchesStatus && matchesType;
    });
  }, [sorted, search, statusFilter, typeFilter]);

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    setOpen(true);
  };

  const openEdit = (plan: ServicePlan) => {
    setEditing(plan);
    setForm({
      name: plan.name,
      description: plan.description || "",
      hoursLabel: plan.hoursLabel || "",
      recurrence: plan.recurrence || "recorrente",
      baseValue: plan.baseValue != null ? String(plan.baseValue) : "",
      active: plan.active !== false,
    });
    setOpen(true);
  };

  const save = useMutation({
    mutationFn: async () => {
      const baseValue =
        form.baseValue.trim() === "" ? null : Number(String(form.baseValue).replace(",", "."));
      if (baseValue != null && (!Number.isFinite(baseValue) || baseValue < 0)) {
        throw new Error("Informe um valor válido para o plano.");
      }
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || null,
        hoursLabel: form.hoursLabel.trim() || null,
        recurrence: form.recurrence,
        baseValue,
        active: form.active,
      };
      if (editing) {
        return fetchJsonOrThrow(`/api/service-plans/${editing.id}`, "Erro ao atualizar plano.", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      return fetchJsonOrThrow("/api/service-plans", "Erro ao criar plano.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-plans"] });
      setOpen(false);
      setEditing(null);
      toast({ title: "Plano salvo" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const remove = useMutation({
    mutationFn: (id: number) =>
      fetchJsonOrThrow(`/api/service-plans/${id}`, "Erro ao excluir plano.", { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/service-plans"] });
      toast({ title: "Plano removido" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const askRemove = (plan: ServicePlan) => {
    confirm({
      title: "Excluir plano",
      description: `Excluir o plano "${plan.name}"? Esta ação não pode ser desfeita.`,
      confirmText: "Excluir",
      pendingText: "Excluindo...",
      variant: "destructive",
      onConfirm: () => remove.mutateAsync(plan.id),
    });
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <Layers className="h-3 w-3" />
              Catálogo comercial
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Planos de serviço
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Catálogo da organização (Standard, Premium, VIP...). Usado nos contratos do Financeiro.
            </p>
          </div>
          <Button className="w-full shadow-lg shadow-primary/20 sm:w-auto" onClick={openCreate}>
            <Plus className="mr-2 h-4 w-4" /> Novo plano
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard title="Ativos" value={kpis.active} sub="Disponíveis para contrato" color="#22C55E" />
        <KpiCard title="Inativos" value={kpis.inactive} sub="Fora do catálogo" color="#64748B" />
        <KpiCard title="Recorrentes" value={kpis.recurring} sub="Mensalidade contínua" color="#1F6FEB" />
        <KpiCard title="Avulsos" value={kpis.oneOff} sub="Cobrança pontual" color="#22D3EE" />
      </div>

      <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, código ou descrição..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="border-0 bg-transparent px-0 focus-visible:ring-0"
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {(
            [
              { value: "all", label: "Todos", count: sorted.length },
              { value: "active", label: "Ativos", count: kpis.active },
              { value: "inactive", label: "Inativos", count: kpis.inactive },
            ] as const
          ).map((option) => (
            <Button
              key={option.value}
              type="button"
              variant={statusFilter === option.value ? "default" : "outline"}
              size="sm"
              className="h-8 gap-2 rounded-lg px-3"
              onClick={() => setStatusFilter(option.value)}
            >
              {option.label}
              <span className="rounded-md bg-background/25 px-1.5 text-xs">{option.count}</span>
            </Button>
          ))}
          <Select value={typeFilter} onValueChange={(value) => setTypeFilter(value as TypeFilter)}>
            <SelectTrigger className="h-8 w-[150px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todos os tipos</SelectItem>
              <SelectItem value="recorrente">Recorrente</SelectItem>
              <SelectItem value="avulso">Avulso</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {plansQuery.isLoading ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : plansQuery.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          Não foi possível carregar os planos.
        </div>
      ) : sorted.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Layers className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold">Nenhum plano cadastrado</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Crie o catálogo de serviços para agilizar a criação de contratos no Financeiro.
          </p>
          <Button className="mt-4 gap-2" onClick={openCreate}>
            <Plus className="h-4 w-4" /> Novo plano
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center text-sm text-muted-foreground">
          Nenhum resultado para os filtros atuais.
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((plan) => (
              <div key={plan.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{plan.name}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{plan.code}</p>
                  </div>
                  <p className="text-sm font-semibold">{formatMoney(plan.baseValue)}</p>
                </div>
                {plan.description ? (
                  <p className="mt-2 text-xs text-muted-foreground">{plan.description}</p>
                ) : null}
                <div className="mt-3 flex flex-wrap gap-1.5">
                  <Badge variant="outline" className="font-normal">
                    {plan.recurrence === "avulso" ? "Avulso" : "Recorrente"}
                  </Badge>
                  <Badge
                    variant="outline"
                    className={cn(
                      "font-normal",
                      plan.active !== false
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-border bg-muted text-muted-foreground",
                    )}
                  >
                    {plan.active !== false ? "Ativo" : "Inativo"}
                  </Badge>
                  {plan.hoursLabel ? <Badge variant="secondary">{plan.hoursLabel}</Badge> : null}
                </div>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="outline" className="flex-1" onClick={() => openEdit(plan)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Editar
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Excluir ${plan.name}`}
                    onClick={() => askRemove(plan)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>Nome</TableHead>
                    <TableHead>Código</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Carga</TableHead>
                    <TableHead>Valor modelo</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((plan) => (
                    <TableRow key={plan.id} className="hover:bg-muted/40">
                      <TableCell>
                        <div className="font-medium">{plan.name}</div>
                        {plan.description ? (
                          <div className="text-xs text-muted-foreground">{plan.description}</div>
                        ) : null}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{plan.code}</TableCell>
                      <TableCell>
                        <Badge variant="outline" className="font-normal">
                          {plan.recurrence === "avulso" ? "Avulso" : "Recorrente"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">{plan.hoursLabel || "—"}</TableCell>
                      <TableCell>{formatMoney(plan.baseValue)}</TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={cn(
                            "font-normal",
                            plan.active !== false
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-border bg-muted text-muted-foreground",
                          )}
                        >
                          {plan.active !== false ? "Ativo" : "Inativo"}
                        </Badge>
                      </TableCell>
                      <TableCell className="space-x-2 text-right">
                        <Button size="sm" variant="outline" onClick={() => openEdit(plan)}>
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          aria-label={`Excluir ${plan.name}`}
                          onClick={() => askRemove(plan)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar plano" : "Novo plano"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Nome *</Label>
              <Input
                value={form.name}
                onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))}
                placeholder="Ex.: Premium, Recorrente 12h"
              />
            </div>
            <div className="space-y-1">
              <Label>Descrição</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                rows={2}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Carga / etiqueta</Label>
                <Input
                  value={form.hoursLabel}
                  onChange={(e) => setForm((s) => ({ ...s, hoursLabel: e.target.value }))}
                  placeholder="Opcional"
                />
              </div>
              <div className="space-y-1">
                <Label>Tipo</Label>
                <Select value={form.recurrence} onValueChange={(v) => setForm((s) => ({ ...s, recurrence: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="recorrente">Recorrente</SelectItem>
                    <SelectItem value="avulso">Avulso</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Valor do modelo (R$)</Label>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={form.baseValue}
                onChange={(e) => setForm((s) => ({ ...s, baseValue: e.target.value }))}
                placeholder="Ex.: 3200"
              />
              <p className="text-xs text-muted-foreground">
                Sugestão ao criar contrato. O valor final continua editável no Financeiro.
              </p>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.active} onCheckedChange={(checked) => setForm((s) => ({ ...s, active: checked }))} />
              Ativo
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || !form.name.trim()}>
                {save.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
