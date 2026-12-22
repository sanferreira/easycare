import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { AlertTriangle, CheckCircle2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { fetchJsonOrThrow } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";
import type { Occurrence } from "@shared/schema";

type OccurrenceWithResident = Occurrence & { residentName?: string };
type StatusFilter = "all" | "open" | "in_progress" | "resolved";

const occurrenceSchema = z.object({
  type: z.string().min(2, "Tipo obrigatório"),
  description: z.string().min(5, "Descrição obrigatória"),
  severity: z.enum(["low", "medium", "high", "critical"]).default("low"),
  status: z.enum(["open", "in_progress", "resolved"]).default("open"),
  resolution: z.string().optional(),
});

const severityLabel: Record<string, string> = {
  low: "Leve",
  medium: "Moderada",
  high: "Grave",
  critical: "Crítica",
};

const statusLabel: Record<string, string> = {
  open: "Aberta",
  in_progress: "Em andamento",
  resolved: "Resolvida",
};

function SeverityBadge({ value }: { value?: string | null }) {
  const key = value || "low";
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        key === "low" && "border-emerald-200 bg-emerald-50 text-emerald-700",
        key === "medium" && "border-amber-200 bg-amber-50 text-amber-800",
        key === "high" && "border-orange-200 bg-orange-50 text-orange-800",
        key === "critical" && "border-rose-200 bg-rose-50 text-rose-700",
      )}
    >
      {severityLabel[key] ?? key}
    </Badge>
  );
}

function StatusBadge({ value }: { value?: string | null }) {
  const key = value || "open";
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        key === "open" && "border-sky-200 bg-sky-50 text-sky-700",
        key === "in_progress" && "border-violet-200 bg-violet-50 text-violet-700",
        key === "resolved" && "border-border bg-muted text-muted-foreground",
      )}
    >
      {statusLabel[key] ?? key}
    </Badge>
  );
}

type Props = { residentId: number; canEdit: boolean };

export function ResidentOccurrenceSection({ residentId, canEdit }: Props) {
  const { toast } = useToast();
  const { confirm, confirmDialog } = useConfirmDialog();
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingOccurrence, setEditingOccurrence] = useState<OccurrenceWithResident | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const occurrenceForm = useForm<z.infer<typeof occurrenceSchema>>({
    resolver: zodResolver(occurrenceSchema),
    defaultValues: {
      type: "Saúde",
      description: "",
      severity: "low",
      status: "open",
      resolution: "",
    },
  });

  const watchedStatus = occurrenceForm.watch("status");

  const occurrencesQuery = useQuery<OccurrenceWithResident[]>({
    queryKey: ["/api/occurrences", "resident-section", residentId],
    enabled: residentId > 0,
    queryFn: () =>
      fetchJsonOrThrow(`/api/occurrences?residentId=${residentId}`, "Erro ao carregar ocorrências."),
  });

  const occurrences = occurrencesQuery.data ?? [];

  const kpis = useMemo(() => {
    const open = occurrences.filter((item) => item.status === "open").length;
    const inProgress = occurrences.filter((item) => item.status === "in_progress").length;
    const resolved = occurrences.filter((item) => item.status === "resolved").length;
    const critical = occurrences.filter(
      (item) => (item.severity === "high" || item.severity === "critical") && item.status !== "resolved",
    ).length;
    return { open, inProgress, resolved, critical, total: occurrences.length };
  }, [occurrences]);

  const filterOptions = useMemo(
    () => [
      { value: "all" as const, label: "Todas", count: occurrences.length },
      { value: "open" as const, label: "Abertas", count: kpis.open },
      { value: "in_progress" as const, label: "Em andamento", count: kpis.inProgress },
      { value: "resolved" as const, label: "Resolvidas", count: kpis.resolved },
    ],
    [occurrences.length, kpis.open, kpis.inProgress, kpis.resolved],
  );

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return occurrences.filter((item) => {
      const matchesSearch =
        query.length === 0 ||
        [item.type, item.description, item.resolution, severityLabel[item.severity], statusLabel[item.status]]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesStatus = statusFilter === "all" || item.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [occurrences, search, statusFilter]);

  const invalidateOccurrenceQueries = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/occurrences"] });
    queryClient.invalidateQueries({ queryKey: ["/api/occurrences", "resident-section", residentId] });
    queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
  };

  const createOccurrence = useMutation({
    mutationFn: (data: z.infer<typeof occurrenceSchema>) =>
      fetchJsonOrThrow("/api/occurrences", "Erro ao registrar ocorrência.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId,
          type: data.type.trim(),
          description: data.description.trim(),
          severity: data.severity,
          status: data.status,
          resolution: data.resolution?.trim() || null,
        }),
      }),
    onSuccess: () => {
      invalidateOccurrenceQueries();
      setIsDialogOpen(false);
      setEditingOccurrence(null);
      occurrenceForm.reset({
        type: "Saúde",
        description: "",
        severity: "low",
        status: "open",
        resolution: "",
      });
      toast({ title: "Ocorrência registrada com sucesso" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const updateOccurrence = useMutation({
    mutationFn: ({ id, data }: { id: number; data: z.infer<typeof occurrenceSchema> }) =>
      fetchJsonOrThrow(`/api/occurrences/${id}`, "Erro ao atualizar ocorrência.", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId,
          type: data.type.trim(),
          description: data.description.trim(),
          severity: data.severity,
          status: data.status,
          resolution: data.resolution?.trim() || null,
          resolvedAt: data.status === "resolved" ? new Date().toISOString() : undefined,
        }),
      }),
    onSuccess: () => {
      invalidateOccurrenceQueries();
      setIsDialogOpen(false);
      setEditingOccurrence(null);
      toast({ title: "Ocorrência atualizada com sucesso" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const deleteOccurrence = useMutation({
    mutationFn: (id: number) =>
      fetchJsonOrThrow(`/api/occurrences/${id}`, "Erro ao excluir ocorrência.", { method: "DELETE" }),
    onSuccess: () => {
      invalidateOccurrenceQueries();
      toast({ title: "Ocorrência removida" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const openCreateDialog = () => {
    setEditingOccurrence(null);
    occurrenceForm.reset({
      type: "Saúde",
      description: "",
      severity: "low",
      status: "open",
      resolution: "",
    });
    setIsDialogOpen(true);
  };

  const openEditDialog = (occurrence: OccurrenceWithResident) => {
    setEditingOccurrence(occurrence);
    occurrenceForm.reset({
      type: occurrence.type || "",
      description: occurrence.description || "",
      severity: (occurrence.severity as "low" | "medium" | "high" | "critical") || "low",
      status: (occurrence.status as "open" | "in_progress" | "resolved") || "open",
      resolution: occurrence.resolution || "",
    });
    setIsDialogOpen(true);
  };

  const askDelete = (occurrence: OccurrenceWithResident) => {
    confirm({
      title: "Excluir ocorrência",
      description: `Excluir a ocorrência "${occurrence.type}"? Esta ação não pode ser desfeita.`,
      confirmText: "Excluir",
      pendingText: "Excluindo...",
      variant: "destructive",
      onConfirm: () => deleteOccurrence.mutateAsync(occurrence.id),
    });
  };

  const isSaving = createOccurrence.isPending || updateOccurrence.isPending;

  return (
    <div className="space-y-4">
      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card shadow-sm">
        <div className="flex flex-col gap-3 border-b border-border/70 px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground">Ocorrências</h3>
            <p className="text-[11px] text-muted-foreground">
              Intercorrências clínicas e pendências da equipe
            </p>
          </div>
          {canEdit ? (
            <Button size="sm" className="h-8 gap-1.5 rounded-lg" onClick={openCreateDialog}>
              <Plus className="h-3.5 w-3.5" />
              Nova
            </Button>
          ) : (
            <div className="rounded-lg border border-dashed border-border/70 px-3 py-1.5 text-[11px] text-muted-foreground">
              Somente leitura
            </div>
          )}
        </div>

        <div className="grid gap-px border-b border-border/70 bg-border/50 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: "Abertas", value: kpis.open, color: "#1F6FEB" },
            { label: "Em andamento", value: kpis.inProgress, color: "#F59E0B" },
            { label: "Resolvidas", value: kpis.resolved, color: "#22C55E" },
            { label: "Atenção", value: kpis.critical, color: "#EF4444" },
          ].map((item) => (
            <div key={item.label} className="bg-card px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full" style={{ background: item.color }} />
                <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">{item.label}</p>
              </div>
              <p className="mt-1.5 text-xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
                {item.value}
              </p>
            </div>
          ))}
        </div>

        <div className="space-y-3 border-b border-border/70 px-3 py-3 sm:px-4">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Buscar por tipo, descrição ou resolução..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="h-8 border-0 bg-transparent px-0 shadow-none focus-visible:ring-0"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible">
            {filterOptions.map((option) => (
              <Button
                key={option.value}
                type="button"
                variant={statusFilter === option.value ? "default" : "outline"}
                size="sm"
                className="h-7 shrink-0 gap-1.5 rounded-lg px-2.5 text-xs"
                onClick={() => setStatusFilter(option.value)}
              >
                <span>{option.label}</span>
                <span className="rounded-md bg-background/25 px-1.5 text-[10px]">{option.count}</span>
              </Button>
            ))}
          </div>
        </div>

        {occurrencesQuery.isLoading ? (
          <div className="space-y-3 p-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <Skeleton key={index} className="h-14 w-full" />
            ))}
          </div>
        ) : occurrencesQuery.error ? (
          <div className="m-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            {occurrencesQuery.error instanceof Error
              ? occurrencesQuery.error.message
              : "Erro ao carregar ocorrências."}
          </div>
        ) : occurrences.length === 0 ? (
          <div className="flex min-h-[180px] flex-col items-center justify-center px-4 py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-foreground">Nenhuma ocorrência registrada</p>
            <p className="mt-1 max-w-sm text-xs leading-5 text-muted-foreground">
              Registre intercorrências para manter o histórico clínico do paciente.
            </p>
            {canEdit ? (
              <Button size="sm" className="mt-4 h-8 gap-1.5 rounded-lg" onClick={openCreateDialog}>
                <Plus className="h-3.5 w-3.5" />
                Nova ocorrência
              </Button>
            ) : null}
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex min-h-[140px] flex-col items-center justify-center px-4 py-8 text-center">
            <p className="text-sm font-semibold">Nenhum resultado</p>
            <p className="mt-1 text-xs text-muted-foreground">Ajuste a busca ou o filtro de status.</p>
          </div>
        ) : (
          <>
            <div className="divide-y divide-border/50 md:hidden">
              {filtered.map((occurrence) => (
                <div key={occurrence.id} className="px-3 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">{occurrence.type}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {occurrence.createdAt
                          ? format(new Date(occurrence.createdAt), "dd/MM/yyyy HH:mm")
                          : "—"}
                      </p>
                    </div>
                    {canEdit ? (
                      <div className="flex items-center gap-0.5">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          aria-label="Editar ocorrência"
                          onClick={() => openEditDialog(occurrence)}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                          aria-label="Excluir ocorrência"
                          disabled={deleteOccurrence.isPending}
                          onClick={() => askDelete(occurrence)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : null}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <SeverityBadge value={occurrence.severity} />
                    <StatusBadge value={occurrence.status} />
                  </div>
                  <p className="mt-2 text-sm text-muted-foreground">{occurrence.description}</p>
                  {occurrence.resolution ? (
                    <p className="mt-2 rounded-lg bg-muted/50 px-2.5 py-2 text-xs text-foreground">
                      <span className="font-medium">Resolução:</span> {occurrence.resolution}
                    </p>
                  ) : null}
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader className="bg-muted/30">
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Gravidade</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Data</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((occurrence) => (
                    <TableRow key={occurrence.id} className="hover:bg-muted/40">
                      <TableCell className="font-medium">{occurrence.type}</TableCell>
                      <TableCell>
                        <SeverityBadge value={occurrence.severity} />
                      </TableCell>
                      <TableCell>
                        <StatusBadge value={occurrence.status} />
                      </TableCell>
                      <TableCell>
                        {occurrence.createdAt
                          ? format(new Date(occurrence.createdAt), "dd/MM/yyyy HH:mm")
                          : "—"}
                      </TableCell>
                      <TableCell className="max-w-[320px]">
                        <p className="truncate">{occurrence.description}</p>
                        {occurrence.resolution ? (
                          <p className="mt-1 truncate text-xs text-muted-foreground">
                            Resolução: {occurrence.resolution}
                          </p>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right">
                        {canEdit ? (
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0"
                              aria-label="Editar ocorrência"
                              onClick={() => openEditDialog(occurrence)}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                              aria-label="Excluir ocorrência"
                              disabled={deleteOccurrence.isPending}
                              onClick={() => askDelete(occurrence)}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Somente leitura
                          </span>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </>
        )}
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingOccurrence ? "Editar ocorrência" : "Nova ocorrência"}</DialogTitle>
          </DialogHeader>
          <Form {...occurrenceForm}>
            <form
              onSubmit={occurrenceForm.handleSubmit((data) => {
                if (editingOccurrence) updateOccurrence.mutate({ id: editingOccurrence.id, data });
                else createOccurrence.mutate(data);
              })}
              className="space-y-4"
            >
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={occurrenceForm.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Tipo *</FormLabel>
                      <FormControl>
                        <Input {...field} placeholder="Ex.: Queda, febre, recusa alimentar" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={occurrenceForm.control}
                  name="severity"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Gravidade</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="low">Leve</SelectItem>
                          <SelectItem value="medium">Moderada</SelectItem>
                          <SelectItem value="high">Grave</SelectItem>
                          <SelectItem value="critical">Crítica</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  control={occurrenceForm.control}
                  name="status"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Status</FormLabel>
                      <Select onValueChange={field.onChange} value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="open">Aberta</SelectItem>
                          <SelectItem value="in_progress">Em andamento</SelectItem>
                          <SelectItem value="resolved">Resolvida</SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={occurrenceForm.control}
                  name="resolution"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        Resolução {watchedStatus === "resolved" ? "*" : "(opcional)"}
                      </FormLabel>
                      <FormControl>
                        <Input {...field} value={field.value ?? ""} placeholder="Como foi resolvido" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={occurrenceForm.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Descrição *</FormLabel>
                    <FormControl>
                      <Textarea {...field} rows={4} placeholder="Descreva o que aconteceu e as ações tomadas." />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setIsDialogOpen(false)} disabled={isSaving}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={isSaving}>
                  {isSaving ? "Salvando..." : editingOccurrence ? "Salvar" : "Registrar"}
                </Button>
              </div>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
