import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ClipboardCheck, Plus, Search, UserPlus, Users } from "lucide-react";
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

type ApprovedProcess = {
  id: number;
  candidateName: string;
  phone: string | null;
  email: string | null;
  formation: string | null;
  uniformSize: string | null;
  notes: string | null;
  status: string;
  approvedAt: string | null;
};

type StatusFilter = "all" | "aprovado" | "convertido";

const emptyForm = {
  candidateName: "",
  phone: "",
  email: "",
  formation: "",
  uniformSize: "",
  notes: "",
};

const STATUS_LABELS: Record<string, string> = {
  aprovado: "Aguardando banco",
  convertido: "No banco",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        status === "convertido"
          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
          : "border-amber-200 bg-amber-50 text-amber-800",
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </Badge>
  );
}

function KpiCard({
  title,
  value,
  sub,
  color,
  icon: Icon,
}: {
  title: string;
  value: number;
  sub: string;
  color: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
      <div
        className="pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full opacity-[0.07]"
        style={{ background: color }}
      />
      <div className="flex items-center gap-2.5">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl" style={{ background: `${color}16` }}>
          <Icon className="h-4 w-4" style={{ color }} />
        </div>
        <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{title}</p>
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
        {value}
      </p>
      <p className="mt-1.5 text-xs text-muted-foreground">{sub}</p>
    </div>
  );
}

export default function Processos() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [convertId, setConvertId] = useState<number | null>(null);
  const [workforceStatus, setWorkforceStatus] = useState("reserva");
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const listQuery = useQuery<ApprovedProcess[]>({
    queryKey: ["/api/approved-processes"],
    queryFn: () => fetchJsonOrThrow("/api/approved-processes", "Erro ao carregar processos."),
  });

  const rows = listQuery.data ?? [];

  const kpis = useMemo(() => {
    const waiting = rows.filter((row) => row.status === "aprovado").length;
    const converted = rows.filter((row) => row.status === "convertido").length;
    return { total: rows.length, waiting, converted };
  }, [rows]);

  const filterOptions = useMemo(
    () => [
      { value: "all" as const, label: "Todos", count: rows.length },
      { value: "aprovado" as const, label: "Aguardando", count: kpis.waiting },
      { value: "convertido" as const, label: "No banco", count: kpis.converted },
    ],
    [rows.length, kpis.waiting, kpis.converted],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows.filter((row) => {
      const matchesSearch =
        query.length === 0 ||
        [row.candidateName, row.phone, row.email, row.formation, row.uniformSize]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus = statusFilter === "all" || row.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [rows, search, statusFilter]);

  const save = useMutation({
    mutationFn: async () =>
      fetchJsonOrThrow("/api/approved-processes", "Erro ao salvar processo.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          candidateName: form.candidateName.trim(),
          phone: form.phone.trim() || null,
          email: form.email.trim() || null,
          formation: form.formation.trim() || null,
          uniformSize: form.uniformSize.trim() || null,
          notes: form.notes.trim() || null,
        }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/approved-processes"] });
      setOpen(false);
      setForm(emptyForm);
      toast({ title: "Processo aprovado cadastrado" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const convert = useMutation({
    mutationFn: async () =>
      fetchJsonOrThrow(`/api/approved-processes/${convertId}/convert-to-staff`, "Erro ao converter.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ workforceStatus }),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/approved-processes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/staff"] });
      setConvertId(null);
      toast({ title: "Colaborador adicionado ao banco" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <ClipboardCheck className="h-3 w-3" />
              Seleção e banco
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Processos aprovados
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Candidatos que passaram no seletivo e aguardam chamada (reserva) ou contratação.
            </p>
          </div>
          <Button className="w-full shadow-lg shadow-primary/20 sm:w-auto" onClick={() => setOpen(true)}>
            <Plus className="mr-2 h-4 w-4" /> Novo aprovado
          </Button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <KpiCard title="Total" value={kpis.total} sub="Candidatos cadastrados" color="#1F6FEB" icon={Users} />
        <KpiCard title="Aguardando" value={kpis.waiting} sub="Prontos para o banco" color="#F59E0B" icon={ClipboardCheck} />
        <KpiCard title="No banco" value={kpis.converted} sub="Já convertidos em equipe" color="#22C55E" icon={UserPlus} />
      </div>

      <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
        <div className="flex items-center gap-2">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Buscar por nome, telefone, e-mail ou formação..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="border-0 bg-transparent px-0 focus-visible:ring-0"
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

      {listQuery.isLoading ? (
        <div className="space-y-3 rounded-xl border border-border bg-card p-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <Skeleton key={index} className="h-12 w-full" />
          ))}
        </div>
      ) : listQuery.isError ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-6 text-sm text-destructive">
          Não foi possível carregar os processos.
        </div>
      ) : rows.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <ClipboardCheck className="h-5 w-5" />
          </div>
          <p className="mt-3 text-sm font-semibold">Nenhum processo aprovado ainda</p>
          <p className="mt-1 max-w-sm text-xs text-muted-foreground">
            Cadastre candidatos aprovados no seletivo para alimentar o banco da equipe.
          </p>
          <Button className="mt-4 gap-2" onClick={() => setOpen(true)}>
            <Plus className="h-4 w-4" /> Novo aprovado
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center text-sm text-muted-foreground">
          Nenhum resultado para os filtros atuais.
        </div>
      ) : (
        <>
          <div className="space-y-3 md:hidden">
            {filtered.map((row) => (
              <div key={row.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-foreground">{row.candidateName}</p>
                    <p className="text-xs text-muted-foreground">
                      {[row.phone, row.email].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </div>
                  <StatusBadge status={row.status} />
                </div>
                <div className="mt-3 grid gap-1 text-xs text-muted-foreground">
                  <p>Formação: {row.formation || "—"}</p>
                  <p>Fardamento: {row.uniformSize || "—"}</p>
                  <p>Aprovado em: {row.approvedAt ? format(new Date(row.approvedAt), "dd/MM/yyyy") : "—"}</p>
                </div>
                {row.status === "aprovado" ? (
                  <Button size="sm" variant="outline" className="mt-3 w-full" onClick={() => setConvertId(row.id)}>
                    <UserPlus className="mr-1 h-3.5 w-3.5" /> Ir para banco
                  </Button>
                ) : null}
              </div>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-xl border border-border bg-card shadow-sm md:block">
            <div className="overflow-x-auto">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow>
                    <TableHead>Candidato</TableHead>
                    <TableHead>Formação</TableHead>
                    <TableHead>Fardamento</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Aprovado em</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((row) => (
                    <TableRow key={row.id} className="hover:bg-muted/40">
                      <TableCell>
                        <div className="font-medium">{row.candidateName}</div>
                        <div className="text-xs text-muted-foreground">
                          {[row.phone, row.email].filter(Boolean).join(" · ") || "—"}
                        </div>
                      </TableCell>
                      <TableCell>{row.formation || "—"}</TableCell>
                      <TableCell>{row.uniformSize || "—"}</TableCell>
                      <TableCell>
                        <StatusBadge status={row.status} />
                      </TableCell>
                      <TableCell>
                        {row.approvedAt ? format(new Date(row.approvedAt), "dd/MM/yyyy") : "—"}
                      </TableCell>
                      <TableCell className="text-right">
                        {row.status === "aprovado" ? (
                          <Button size="sm" variant="outline" onClick={() => setConvertId(row.id)}>
                            <UserPlus className="mr-1 h-3.5 w-3.5" /> Ir para banco
                          </Button>
                        ) : null}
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
            <DialogTitle>Novo processo aprovado</DialogTitle>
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
              <Input value={form.candidateName} onChange={(e) => setForm((s) => ({ ...s, candidateName: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Telefone</Label>
                <Input value={form.phone} onChange={(e) => setForm((s) => ({ ...s, phone: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label>E-mail</Label>
                <Input value={form.email} onChange={(e) => setForm((s) => ({ ...s, email: e.target.value }))} />
              </div>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Formação</Label>
                <Input
                  value={form.formation}
                  onChange={(e) => setForm((s) => ({ ...s, formation: e.target.value }))}
                  placeholder="Ex.: Cuidador, técnico"
                />
              </div>
              <div className="space-y-1">
                <Label>Tamanho fardamento</Label>
                <Input
                  value={form.uniformSize}
                  onChange={(e) => setForm((s) => ({ ...s, uniformSize: e.target.value }))}
                  placeholder="P / M / G / GG"
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Observações</Label>
              <Textarea value={form.notes} onChange={(e) => setForm((s) => ({ ...s, notes: e.target.value }))} rows={2} />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={save.isPending || !form.candidateName.trim()}>
                {save.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={convertId != null} onOpenChange={(v) => !v && setConvertId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Adicionar ao banco de equipe</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <Label>Status inicial</Label>
              <Select value={workforceStatus} onValueChange={setWorkforceStatus}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="reserva">Reserva (aguarda plantão)</SelectItem>
                  <SelectItem value="contratado">Contratado (ativo)</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setConvertId(null)}>
                Cancelar
              </Button>
              <Button onClick={() => convert.mutate()} disabled={convert.isPending}>
                {convert.isPending ? "Confirmando..." : "Confirmar"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
