import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, isSameDay, isToday, isTomorrow, startOfDay } from "date-fns";
import { ptBR } from "date-fns/locale";
import {
  AlarmClock,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Plus,
  Search,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { fetchJsonOrThrow } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";

type Reminder = {
  id: number;
  title: string;
  description: string | null;
  category: string;
  dueAt: string;
  status: string;
};

type StatusFilter = "all" | "pending" | "overdue" | "done";

const emptyForm = {
  title: "",
  description: "",
  category: "visita",
  dueAt: "",
};

const CATEGORY_LABELS: Record<string, string> = {
  visita: "Visita ao cliente",
  pagador: "Criar / rotina pagador",
  rotina: "Rotina operacional",
  geral: "Geral",
};

function isOverdue(row: Reminder) {
  return row.status === "pending" && new Date(row.dueAt).getTime() < Date.now();
}

function groupLabel(date: Date) {
  if (isToday(date)) return "Hoje";
  if (isTomorrow(date)) return "Amanhã";
  return format(date, "EEEE, dd 'de' MMMM", { locale: ptBR });
}

function AgendaKpiCard({
  title,
  value,
  sub,
  icon: Icon,
  color,
}: {
  title: string;
  value: number;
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

function EmptyAgenda({ onCreate }: { onCreate: () => void }) {
  return (
    <div className="flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <CalendarDays className="h-5 w-5" />
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">Nenhum lembrete na agenda</p>
      <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
        Crie visitas, rotinas de pagador e outros compromissos com notificação.
      </p>
      <Button className="mt-4 gap-2" onClick={onCreate}>
        <Plus className="h-4 w-4" />
        Novo lembrete
      </Button>
    </div>
  );
}

function StatusBadge({ row }: { row: Reminder }) {
  if (row.status === "done") {
    return <Badge variant="secondary">Concluído</Badge>;
  }
  if (isOverdue(row)) {
    return <Badge variant="destructive">Atrasado</Badge>;
  }
  return (
    <Badge variant="outline" className="border-sky-200 bg-sky-50 text-sky-700">
      Pendente
    </Badge>
  );
}

export default function Agenda() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const listQuery = useQuery<Reminder[]>({
    queryKey: ["/api/agenda-reminders"],
    queryFn: () => fetchJsonOrThrow("/api/agenda-reminders", "Erro ao carregar agenda."),
  });

  const reminders = listQuery.data ?? [];

  const kpis = useMemo(() => {
    const pending = reminders.filter((row) => row.status === "pending" && !isOverdue(row)).length;
    const overdue = reminders.filter((row) => isOverdue(row)).length;
    const done = reminders.filter((row) => row.status === "done").length;
    const today = reminders.filter(
      (row) => row.status === "pending" && isToday(new Date(row.dueAt)),
    ).length;
    return { pending, overdue, done, today };
  }, [reminders]);

  const filterOptions = useMemo(
    () => [
      { value: "all" as const, label: "Todos", count: reminders.length },
      {
        value: "pending" as const,
        label: "Pendentes",
        count: reminders.filter((row) => row.status === "pending" && !isOverdue(row)).length,
      },
      {
        value: "overdue" as const,
        label: "Atrasados",
        count: reminders.filter((row) => isOverdue(row)).length,
      },
      {
        value: "done" as const,
        label: "Concluídos",
        count: reminders.filter((row) => row.status === "done").length,
      },
    ],
    [reminders],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return [...reminders]
      .filter((row) => {
        const matchesSearch =
          query.length === 0 ||
          [row.title, row.description, CATEGORY_LABELS[row.category] || row.category]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(query);
        const matchesStatus =
          statusFilter === "all" ||
          (statusFilter === "pending" && row.status === "pending" && !isOverdue(row)) ||
          (statusFilter === "overdue" && isOverdue(row)) ||
          (statusFilter === "done" && row.status === "done");
        const matchesCategory = categoryFilter === "all" || row.category === categoryFilter;
        return matchesSearch && matchesStatus && matchesCategory;
      })
      .sort((a, b) => new Date(a.dueAt).getTime() - new Date(b.dueAt).getTime());
  }, [reminders, search, statusFilter, categoryFilter]);

  const grouped = useMemo(() => {
    const map = new Map<string, Reminder[]>();
    for (const row of filtered) {
      const key = format(startOfDay(new Date(row.dueAt)), "yyyy-MM-dd");
      const list = map.get(key) ?? [];
      list.push(row);
      map.set(key, list);
    }
    return Array.from(map.entries()).map(([key, items]) => ({
      key,
      label: groupLabel(new Date(items[0].dueAt)),
      items,
    }));
  }, [filtered]);

  const nextPending = useMemo(
    () =>
      filtered.find((row) => row.status === "pending") ??
      reminders.find((row) => row.status === "pending") ??
      null,
    [filtered, reminders],
  );

  const save = useMutation({
    mutationFn: async () =>
      fetchJsonOrThrow("/api/agenda-reminders", "Erro ao criar lembrete.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: form.title.trim(),
          description: form.description.trim() || null,
          category: form.category,
          dueAt: new Date(form.dueAt).toISOString(),
          notifyAt: new Date(form.dueAt).toISOString(),
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agenda-reminders"] });
      queryClient.invalidateQueries({ queryKey: ["/api/notifications"] });
      setOpen(false);
      setForm(emptyForm);
      toast({ title: "Lembrete criado", description: "Você receberá notificação conforme o compromisso." });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const complete = useMutation({
    mutationFn: (id: number) =>
      fetchJsonOrThrow(`/api/agenda-reminders/${id}`, "Erro ao concluir.", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "done" }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/agenda-reminders"] });
      toast({ title: "Lembrete concluído" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const openCreate = () => {
    setForm(emptyForm);
    setOpen(true);
  };

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <CalendarDays className="h-3 w-3" />
              Compromissos e rotinas
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Agenda
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Visitas, criação de pagador e demais compromissos com notificação.
            </p>
            {nextPending ? (
              <p className="pt-1 text-xs text-muted-foreground">
                Próximo:{" "}
                <span className="font-medium text-foreground">{nextPending.title}</span>
                {" · "}
                {format(new Date(nextPending.dueAt), "dd/MM HH:mm")}
              </p>
            ) : null}
          </div>
          <Button onClick={openCreate} className="w-full shadow-lg shadow-primary/20 sm:w-auto">
            <Plus className="mr-2 h-4 w-4" /> Novo lembrete
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <AgendaKpiCard title="Hoje" value={kpis.today} sub="Pendentes do dia" icon={AlarmClock} color="#1F6FEB" />
        <AgendaKpiCard title="Pendentes" value={kpis.pending} sub="No prazo" icon={Clock3} color="#22D3EE" />
        <AgendaKpiCard title="Atrasados" value={kpis.overdue} sub="Precisam de atenção" icon={Bell} color="#EF4444" />
        <AgendaKpiCard title="Concluídos" value={kpis.done} sub="Finalizados" icon={CheckCircle2} color="#22C55E" />
      </div>

      <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por título, detalhes ou categoria..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="border-0 bg-transparent px-0 focus-visible:ring-0"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full lg:w-[220px]">
              <SelectValue placeholder="Categoria" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as categorias</SelectItem>
              {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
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

      {listQuery.isLoading ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-14 w-full" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-destructive/30 bg-destructive/5 px-4 py-8 text-center">
          <p className="text-sm font-semibold">Não foi possível carregar a agenda</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => listQuery.refetch()}>
            Tentar de novo
          </Button>
        </div>
      ) : reminders.length === 0 ? (
        <EmptyAgenda onCreate={openCreate} />
      ) : filtered.length === 0 ? (
        <div className="flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
          <p className="text-sm font-semibold">Nenhum resultado</p>
          <p className="mt-1 text-xs text-muted-foreground">Ajuste a busca ou os filtros.</p>
          <Button
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => {
              setSearch("");
              setStatusFilter("all");
              setCategoryFilter("all");
            }}
          >
            Limpar filtros
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          {grouped.map((group) => (
            <div key={group.key} className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <p className="text-sm font-semibold capitalize text-foreground">{group.label}</p>
                <Badge variant="secondary" className="font-normal">
                  {group.items.length}
                </Badge>
              </div>

              <div className="space-y-3 md:hidden">
                {group.items.map((row) => (
                  <div
                    key={row.id}
                    className={cn(
                      "rounded-xl border border-border bg-card p-3 shadow-sm",
                      isOverdue(row) && "border-amber-200 bg-amber-50/40",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-foreground">{row.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {format(new Date(row.dueAt), "HH:mm")} · {CATEGORY_LABELS[row.category] || row.category}
                        </p>
                      </div>
                      <StatusBadge row={row} />
                    </div>
                    {row.description ? (
                      <p className="mt-2 text-sm text-muted-foreground">{row.description}</p>
                    ) : null}
                    <div className="mt-3 flex justify-end">
                      {row.status === "pending" ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={complete.isPending}
                          onClick={() => complete.mutate(row.id)}
                        >
                          <Check className="mr-1 h-3.5 w-3.5" /> Concluir
                        </Button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                          <CheckCircle2 className="h-3.5 w-3.5" /> Concluído
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Quando</TableHead>
                        <TableHead>Título</TableHead>
                        <TableHead>Categoria</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {group.items.map((row) => (
                        <TableRow
                          key={row.id}
                          className={cn("hover:bg-muted/40", isOverdue(row) && "bg-amber-50/40")}
                        >
                          <TableCell className={cn(isOverdue(row) && "font-medium text-amber-700")}>
                            {format(new Date(row.dueAt), "HH:mm")}
                            {isSameDay(new Date(row.dueAt), new Date()) ? null : (
                              <span className="ml-2 text-xs text-muted-foreground">
                                {format(new Date(row.dueAt), "dd/MM")}
                              </span>
                            )}
                          </TableCell>
                          <TableCell>
                            <div className="font-medium">{row.title}</div>
                            {row.description ? (
                              <div className="text-xs text-muted-foreground">{row.description}</div>
                            ) : null}
                          </TableCell>
                          <TableCell>{CATEGORY_LABELS[row.category] || row.category}</TableCell>
                          <TableCell>
                            <StatusBadge row={row} />
                          </TableCell>
                          <TableCell className="text-right">
                            {row.status === "pending" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={complete.isPending}
                                onClick={() => complete.mutate(row.id)}
                              >
                                <Check className="mr-1 h-3.5 w-3.5" /> Concluir
                              </Button>
                            ) : (
                              <Bell className="ml-auto h-4 w-4 text-muted-foreground" />
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Novo lembrete</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              save.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Título *</Label>
              <Input
                value={form.title}
                onChange={(e) => setForm((s) => ({ ...s, title: e.target.value }))}
                placeholder="Ex.: Visita no cliente Silva"
              />
            </div>
            <div className="space-y-1">
              <Label>Categoria</Label>
              <Select value={form.category} onValueChange={(v) => setForm((s) => ({ ...s, category: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Data e hora *</Label>
              <Input
                type="datetime-local"
                value={form.dueAt}
                onChange={(e) => setForm((s) => ({ ...s, dueAt: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Detalhes</Label>
              <Textarea
                value={form.description}
                onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))}
                rows={3}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || !form.title.trim() || !form.dueAt}>
                {save.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
