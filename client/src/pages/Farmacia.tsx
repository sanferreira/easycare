import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format, differenceInCalendarDays, parseISO, isValid } from "date-fns";
import {
  AlertTriangle,
  ArrowDownUp,
  Boxes,
  CheckCircle2,
  Clock3,
  Home,
  Package,
  Plus,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useConfirmDialog } from "@/hooks/use-confirm-dialog";
import { useResidents } from "@/hooks/use-residents";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { fetchJsonOrThrow } from "@/lib/fetch-json";
import { cn } from "@/lib/utils";
import {
  formatPharmacyFormLabel,
  formatPharmacyItemLabel,
  formatPharmacyStrength,
  formatStockUnitLabel,
  PHARMACY_FORM_LABELS,
  PHARMACY_FORM_VALUES,
  STOCK_UNIT_LABELS,
  STOCK_UNIT_VALUES,
  STRENGTH_UNIT_LABELS,
  STRENGTH_UNIT_VALUES,
  type PharmacyForm,
  type StockUnit,
  type StrengthUnit,
  isPharmacyForm,
  isStockUnit,
  isStrengthUnit,
  parseStrengthText,
} from "@shared/pharmacy";

type PharmacyItemRow = {
  id: number;
  name: string;
  activeIngredient: string | null;
  form: string | null;
  strength: string | null;
  strengthValue: number | null;
  strengthUnit: string | null;
  unit: string;
  minStock: number;
  controlled: boolean;
  active: boolean;
  quantityOnHand: number;
};

type PharmacyLotRow = {
  id: number;
  itemId: number;
  itemName?: string;
  scope: string;
  residentId: number | null;
  residentName?: string;
  lotCode: string | null;
  expiryDate: string | null;
  quantityOnHand: number;
  source: string;
  notes: string | null;
  receivedAt: string | null;
};

type PharmacyMovementRow = {
  id: number;
  type: string;
  itemName?: string;
  lotCode?: string | null;
  quantity: number;
  scope: string;
  residentName?: string;
  reason: string | null;
  stockShortage: boolean;
  occurredAt: string | null;
};

type PharmacyAlerts = {
  belowMinimum: Array<{ itemId: number; name: string; minStock: number; quantityOnHand: number; unit: string }>;
  expiringSoon: Array<{
    lotId: number;
    itemName: string;
    lotCode: string | null;
    expiryDate: string;
    quantityOnHand: number;
    scope: string;
    residentName?: string;
  }>;
  expired: Array<{
    lotId: number;
    itemName: string;
    lotCode: string | null;
    expiryDate: string;
    quantityOnHand: number;
    scope: string;
    residentName?: string;
  }>;
};

type CatalogFilter = "all" | "active" | "controlled" | "below";
type PharmacyTab = "catalogo" | "casa" | "caixas" | "movimentos" | "alertas";
type ExpiryTone = "ok" | "soon" | "expired" | "none";

const SOURCE_LABELS: Record<string, string> = {
  purchase: "Compra",
  family: "Família",
  donation: "Doação",
  other: "Outro",
};

const MOVE_LABELS: Record<string, string> = {
  in: "Entrada",
  out: "Saída",
  adjust: "Ajuste",
  waste: "Descarte",
};

function formatDate(value?: string | null) {
  if (!value) return "-";
  try {
    return format(new Date(value), "dd/MM/yyyy");
  } catch {
    return value;
  }
}

function formatDateTime(value?: string | null) {
  if (!value) return "-";
  try {
    return format(new Date(value), "dd/MM/yyyy HH:mm");
  } catch {
    return value;
  }
}

function getExpiryTone(value?: string | null): ExpiryTone {
  if (!value) return "none";
  const date = value.length <= 10 ? parseISO(value) : new Date(value);
  if (!isValid(date)) return "none";
  const days = differenceInCalendarDays(date, new Date());
  if (days < 0) return "expired";
  if (days <= 30) return "soon";
  return "ok";
}

function ExpiryBadge({ value }: { value?: string | null }) {
  const tone = getExpiryTone(value);
  if (tone === "none") return <span className="text-muted-foreground">—</span>;
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-normal",
        tone === "expired" && "border-rose-200 bg-rose-50 text-rose-700",
        tone === "soon" && "border-amber-200 bg-amber-50 text-amber-800",
        tone === "ok" && "border-emerald-200 bg-emerald-50 text-emerald-700",
      )}
    >
      {formatDate(value)}
      {tone === "expired" ? " · vencido" : tone === "soon" ? " · a vencer" : ""}
    </Badge>
  );
}

function PharmacyKpiCard({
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

function EmptyPanel({
  title,
  text,
  actionLabel,
  onAction,
  icon: Icon = Package,
}: {
  title: string;
  text: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <div className="flex min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center">
      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Icon className="h-5 w-5" />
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

function LoadingBlock() {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: 4 }).map((_, index) => (
        <Skeleton key={index} className="h-12 w-full" />
      ))}
    </div>
  );
}

export default function Farmacia() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { confirm, confirmDialog } = useConfirmDialog();
  const { data: residents = [] } = useResidents();

  const [activeTab, setActiveTab] = useState<PharmacyTab>("catalogo");
  const [catalogSearch, setCatalogSearch] = useState("");
  const [catalogFilter, setCatalogFilter] = useState<CatalogFilter>("all");
  const [movementSearch, setMovementSearch] = useState("");
  const [movementType, setMovementType] = useState<string>("all");
  const [movementScope, setMovementScope] = useState<string>("all");

  const [itemDialogOpen, setItemDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<PharmacyItemRow | null>(null);
  const [entryDialogOpen, setEntryDialogOpen] = useState(false);
  const [adjustDialogOpen, setAdjustDialogOpen] = useState(false);
  const [selectedLot, setSelectedLot] = useState<PharmacyLotRow | null>(null);
  const [residentFilter, setResidentFilter] = useState<string>("all");

  const [itemForm, setItemForm] = useState({
    name: "",
    activeIngredient: "",
    form: "" as "" | PharmacyForm,
    strengthValue: "",
    strengthUnit: "" as "" | StrengthUnit,
    unit: "cp" as StockUnit,
    minStock: "0",
    controlled: false,
    active: true,
  });

  const [entryForm, setEntryForm] = useState({
    itemId: "",
    scope: "org",
    residentId: "",
    quantity: "",
    lotCode: "",
    expiryDate: "",
    source: "purchase",
    notes: "",
  });

  const [adjustForm, setAdjustForm] = useState({
    quantityDelta: "",
    type: "adjust",
    reason: "",
  });

  const itemsQuery = useQuery<PharmacyItemRow[]>({
    queryKey: ["/api/pharmacy/items"],
    queryFn: () => fetchJsonOrThrow("/api/pharmacy/items", "Erro ao carregar catálogo."),
  });

  const orgLotsQuery = useQuery<PharmacyLotRow[]>({
    queryKey: ["/api/pharmacy/lots", "org"],
    queryFn: () => fetchJsonOrThrow("/api/pharmacy/lots?scope=org", "Erro ao carregar estoque da casa."),
  });

  const residentLotsQuery = useQuery<PharmacyLotRow[]>({
    queryKey: ["/api/pharmacy/lots", "resident", residentFilter],
    queryFn: () => {
      const qs =
        residentFilter === "all"
          ? "/api/pharmacy/lots?scope=resident"
          : `/api/pharmacy/lots?scope=resident&residentId=${residentFilter}`;
      return fetchJsonOrThrow(qs, "Erro ao carregar caixas dos residentes.");
    },
  });

  const movementsQuery = useQuery<PharmacyMovementRow[]>({
    queryKey: ["/api/pharmacy/movements"],
    queryFn: () => fetchJsonOrThrow("/api/pharmacy/movements", "Erro ao carregar movimentos."),
  });

  const alertsQuery = useQuery<PharmacyAlerts>({
    queryKey: ["/api/pharmacy/alerts"],
    queryFn: () => fetchJsonOrThrow("/api/pharmacy/alerts", "Erro ao carregar alertas."),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/pharmacy/items"] });
    queryClient.invalidateQueries({ queryKey: ["/api/pharmacy/lots"] });
    queryClient.invalidateQueries({ queryKey: ["/api/pharmacy/movements"] });
    queryClient.invalidateQueries({ queryKey: ["/api/pharmacy/alerts"] });
  };

  const saveItem = useMutation({
    mutationFn: async () => {
      if (!itemForm.unit) throw new Error("Unidade de estoque obrigatória.");
      const strengthValueRaw = itemForm.strengthValue.trim();
      const strengthValue = strengthValueRaw ? Number(strengthValueRaw.replace(",", ".")) : null;
      if (strengthValueRaw && (!Number.isFinite(strengthValue) || (strengthValue ?? 0) <= 0)) {
        throw new Error("Concentração inválida.");
      }
      if (strengthValue != null && !itemForm.strengthUnit) {
        throw new Error("Informe a unidade da concentração.");
      }
      if (itemForm.strengthUnit && strengthValue == null) {
        throw new Error("Informe o valor da concentração.");
      }
      const payload = {
        name: itemForm.name.trim(),
        activeIngredient: itemForm.activeIngredient.trim() || null,
        form: itemForm.form || null,
        strengthValue,
        strengthUnit: itemForm.strengthUnit || null,
        unit: itemForm.unit,
        minStock: Number(itemForm.minStock) || 0,
        controlled: itemForm.controlled,
        active: itemForm.active,
      };
      if (editingItem) {
        return fetchJsonOrThrow(`/api/pharmacy/items/${editingItem.id}`, "Erro ao atualizar item.", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }
      return fetchJsonOrThrow("/api/pharmacy/items", "Erro ao criar item.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setItemDialogOpen(false);
      setEditingItem(null);
      toast({ title: editingItem ? "Item atualizado" : "Item cadastrado" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const createEntry = useMutation({
    mutationFn: async () => {
      const quantity = Number(entryForm.quantity);
      if (!entryForm.itemId) throw new Error("Selecione o item.");
      if (!Number.isFinite(quantity) || quantity <= 0) throw new Error("Quantidade inválida.");
      if (entryForm.scope === "resident" && !entryForm.residentId) {
        throw new Error("Selecione o paciente.");
      }
      return fetchJsonOrThrow("/api/pharmacy/entries", "Erro na entrada.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          itemId: Number(entryForm.itemId),
          scope: entryForm.scope,
          residentId: entryForm.scope === "resident" ? Number(entryForm.residentId) : null,
          quantity,
          lotCode: entryForm.lotCode.trim() || null,
          expiryDate: entryForm.expiryDate || null,
          source: entryForm.source,
          notes: entryForm.notes.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setEntryDialogOpen(false);
      toast({ title: "Entrada registrada" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const adjustLot = useMutation({
    mutationFn: async () => {
      if (!selectedLot) throw new Error("Lote não selecionado.");
      let quantityDelta = Number(adjustForm.quantityDelta);
      if (!Number.isFinite(quantityDelta) || quantityDelta === 0) {
        throw new Error("Informe a quantidade.");
      }
      if (adjustForm.type === "waste" && quantityDelta > 0) {
        quantityDelta = -Math.abs(quantityDelta);
      }
      return fetchJsonOrThrow("/api/pharmacy/adjustments", "Erro no ajuste.", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lotId: selectedLot.id,
          quantityDelta,
          type: adjustForm.type,
          reason: adjustForm.reason.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      invalidateAll();
      setAdjustDialogOpen(false);
      setSelectedLot(null);
      toast({ title: "Ajuste registrado" });
    },
    onError: (error: Error) => toast({ variant: "destructive", title: error.message }),
  });

  const openNewItem = () => {
    setEditingItem(null);
    setItemForm({
      name: "",
      activeIngredient: "",
      form: "",
      strengthValue: "",
      strengthUnit: "",
      unit: "cp",
      minStock: "0",
      controlled: false,
      active: true,
    });
    setItemDialogOpen(true);
  };

  const openEditItem = (item: PharmacyItemRow) => {
    setEditingItem(item);
    const parsed =
      item.strengthValue != null && item.strengthUnit
        ? { strengthValue: item.strengthValue, strengthUnit: item.strengthUnit }
        : parseStrengthText(item.strength);
    setItemForm({
      name: item.name,
      activeIngredient: item.activeIngredient || "",
      form: isPharmacyForm(item.form) ? item.form : item.form ? "outro" : "",
      strengthValue: parsed.strengthValue != null ? String(parsed.strengthValue) : "",
      strengthUnit: isStrengthUnit(parsed.strengthUnit) ? parsed.strengthUnit : "",
      unit: isStockUnit(item.unit) ? item.unit : "un",
      minStock: String(item.minStock ?? 0),
      controlled: !!item.controlled,
      active: item.active !== false,
    });
    setItemDialogOpen(true);
  };

  const openEntry = (defaults?: { scope?: string; residentId?: number; itemId?: number }) => {
    setEntryForm({
      itemId: defaults?.itemId ? String(defaults.itemId) : "",
      scope: defaults?.scope === "resident" ? "resident" : "org",
      residentId: defaults?.residentId ? String(defaults.residentId) : "",
      quantity: "",
      lotCode: "",
      expiryDate: "",
      source: defaults?.scope === "resident" ? "family" : "purchase",
      notes: "",
    });
    setEntryDialogOpen(true);
  };

  const openAdjust = (lot: PharmacyLotRow, type: "adjust" | "waste" = "adjust") => {
    setSelectedLot(lot);
    setAdjustForm({ quantityDelta: type === "waste" ? "" : "", type, reason: "" });
    setAdjustDialogOpen(true);
  };

  const askWaste = (lot: PharmacyLotRow) => {
    confirm({
      title: "Descartar lote",
      description: `Registrar descarte de "${lot.itemName || "item"}" (lote ${lot.lotCode || "—"})? Informe a quantidade na próxima etapa.`,
      confirmText: "Continuar",
      onConfirm: async () => {
        openAdjust(lot, "waste");
      },
    });
  };

  const items = itemsQuery.data ?? [];
  const orgLots = orgLotsQuery.data ?? [];
  const residentLots = residentLotsQuery.data ?? [];
  const movements = movementsQuery.data ?? [];
  const alerts = alertsQuery.data;

  const alertCount = useMemo(() => {
    if (!alerts) return 0;
    return alerts.belowMinimum.length + alerts.expiringSoon.length + alerts.expired.length;
  }, [alerts]);

  const activeItems = useMemo(() => items.filter((item) => item.active !== false).length, [items]);

  const filteredItems = useMemo(() => {
    const query = catalogSearch.trim().toLowerCase();
    return items.filter((item) => {
      const strengthText = formatPharmacyStrength(item.strengthValue, item.strengthUnit, item.strength);
      const below = item.minStock > 0 && item.quantityOnHand < item.minStock;
      const matchesSearch =
        query.length === 0 ||
        [
          item.name,
          item.activeIngredient,
          formatPharmacyFormLabel(item.form),
          strengthText,
          formatStockUnitLabel(item.unit),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);

      const matchesFilter =
        catalogFilter === "all" ||
        (catalogFilter === "active" && item.active !== false) ||
        (catalogFilter === "controlled" && item.controlled) ||
        (catalogFilter === "below" && below);

      return matchesSearch && matchesFilter;
    });
  }, [items, catalogSearch, catalogFilter]);

  const catalogFilterOptions = useMemo(() => {
    const belowCount = items.filter((item) => item.minStock > 0 && item.quantityOnHand < item.minStock).length;
    return [
      { value: "all" as const, label: "Todos", count: items.length },
      { value: "active" as const, label: "Ativos", count: items.filter((item) => item.active !== false).length },
      { value: "controlled" as const, label: "Controlados", count: items.filter((item) => item.controlled).length },
      { value: "below" as const, label: "Abaixo do mínimo", count: belowCount },
    ];
  }, [items]);

  const filteredMovements = useMemo(() => {
    const query = movementSearch.trim().toLowerCase();
    return movements.filter((move) => {
      const matchesSearch =
        query.length === 0 ||
        [move.itemName, move.lotCode, move.residentName, move.reason, MOVE_LABELS[move.type]]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(query);
      const matchesType = movementType === "all" || move.type === movementType;
      const matchesScope = movementScope === "all" || move.scope === movementScope;
      return matchesSearch && matchesType && matchesScope;
    });
  }, [movements, movementSearch, movementType, movementScope]);

  const renderLotActions = (lot: PharmacyLotRow) => (
    <div className="flex items-center justify-end gap-1">
      <Button size="sm" variant="outline" onClick={() => openAdjust(lot, "adjust")}>
        Ajuste
      </Button>
      <Button
        size="sm"
        variant="ghost"
        className="text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
        aria-label={`Descartar lote ${lot.lotCode || lot.id}`}
        onClick={() => askWaste(lot)}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </div>
  );

  return (
    <div className="space-y-6 pb-8">
      <div className="relative overflow-hidden rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
              <Package className="h-3 w-3" />
              Estoque clínico
            </div>
            <h1
              className="text-3xl font-semibold tracking-tight text-foreground"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Farmácia
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
              Catálogo, estoque da casa, caixas dos residentes e baixa automática nas doses.
            </p>
          </div>
          <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => openEntry()}>
              <Plus className="mr-2 h-4 w-4" />
              Nova entrada
            </Button>
            <Button className="w-full shadow-lg shadow-primary/20 sm:w-auto" onClick={openNewItem}>
              <Package className="mr-2 h-4 w-4" />
              Novo item
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <PharmacyKpiCard
          title="Itens ativos"
          value={activeItems}
          sub={`${items.length} no catálogo`}
          icon={Package}
          color="#1F6FEB"
        />
        <PharmacyKpiCard
          title="Estoque casa"
          value={orgLots.length}
          sub="Lotes disponíveis"
          icon={Home}
          color="#22C55E"
        />
        <PharmacyKpiCard
          title="Caixas"
          value={residentLots.length}
          sub="Lotes dos residentes"
          icon={Users}
          color="#22D3EE"
        />
        <PharmacyKpiCard
          title="Alertas"
          value={alertCount}
          sub={
            alerts
              ? `${alerts.belowMinimum.length} mínimos · ${alerts.expiringSoon.length} a vencer · ${alerts.expired.length} vencidos`
              : "Monitoramento de validade e saldo"
          }
          icon={AlertTriangle}
          color={alertCount > 0 ? "#EF4444" : "#64748B"}
        />
      </div>

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as PharmacyTab)} className="space-y-4">
        <TabsList className="h-11 w-full justify-start overflow-x-auto rounded-2xl bg-muted/50 p-1">
          <TabsTrigger value="catalogo" className="h-9 shrink-0 rounded-xl px-3.5 text-xs sm:text-sm">
            <Package className="mr-1.5 h-3.5 w-3.5" />
            Catálogo
          </TabsTrigger>
          <TabsTrigger value="casa" className="h-9 shrink-0 rounded-xl px-3.5 text-xs sm:text-sm">
            <Home className="mr-1.5 h-3.5 w-3.5" />
            Estoque casa
          </TabsTrigger>
          <TabsTrigger value="caixas" className="h-9 shrink-0 rounded-xl px-3.5 text-xs sm:text-sm">
            <Boxes className="mr-1.5 h-3.5 w-3.5" />
            Caixas
          </TabsTrigger>
          <TabsTrigger value="movimentos" className="h-9 shrink-0 rounded-xl px-3.5 text-xs sm:text-sm">
            <ArrowDownUp className="mr-1.5 h-3.5 w-3.5" />
            Movimentos
          </TabsTrigger>
          <TabsTrigger value="alertas" className="h-9 shrink-0 gap-1.5 rounded-xl px-3.5 text-xs sm:text-sm">
            <AlertTriangle className="h-3.5 w-3.5" />
            Alertas
            {alertCount > 0 ? (
              <Badge variant="destructive" className="h-5 px-1.5 text-[10px]">
                {alertCount}
              </Badge>
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="catalogo" className="space-y-3">
          <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por nome, princípio ativo, forma ou concentração..."
                value={catalogSearch}
                onChange={(event) => setCatalogSearch(event.target.value)}
                className="border-0 bg-transparent px-0 focus-visible:ring-0"
              />
            </div>
            <div className="flex gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
              {catalogFilterOptions.map((option) => (
                <Button
                  key={option.value}
                  type="button"
                  variant={catalogFilter === option.value ? "default" : "outline"}
                  size="sm"
                  className="h-8 shrink-0 gap-2 rounded-lg px-3"
                  onClick={() => setCatalogFilter(option.value)}
                >
                  <span>{option.label}</span>
                  <span className="rounded-md bg-background/25 px-1.5 text-xs">{option.count}</span>
                </Button>
              ))}
            </div>
          </div>

          {itemsQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <LoadingBlock />
            </div>
          ) : itemsQuery.isError ? (
            <EmptyPanel
              title="Não foi possível carregar o catálogo"
              text="Tente novamente em instantes."
              actionLabel="Recarregar"
              onAction={() => itemsQuery.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyPanel
              title="Nenhum item cadastrado"
              text="Cadastre o catálogo para controlar estoque da casa e caixas dos residentes."
              actionLabel="Novo item"
              onAction={openNewItem}
            />
          ) : filteredItems.length === 0 ? (
            <EmptyPanel
              title="Nenhum resultado"
              text="Ajuste a busca ou os filtros do catálogo."
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredItems.map((item) => {
                  const below = item.minStock > 0 && item.quantityOnHand < item.minStock;
                  const strengthText = formatPharmacyStrength(
                    item.strengthValue,
                    item.strengthUnit,
                    item.strength,
                  );
                  return (
                    <div key={item.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-semibold text-foreground">{item.name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {[
                              item.activeIngredient,
                              formatPharmacyFormLabel(item.form) || null,
                              strengthText,
                            ]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </p>
                        </div>
                        <p className={cn("text-sm font-semibold", below && "text-amber-700")}>
                          {item.quantityOnHand} {formatStockUnitLabel(item.unit)}
                        </p>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {item.active ? <Badge variant="outline">Ativo</Badge> : <Badge variant="secondary">Inativo</Badge>}
                        {item.controlled ? <Badge variant="destructive">Controlado</Badge> : null}
                        {below ? (
                          <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">Abaixo do mínimo</Badge>
                        ) : null}
                      </div>
                      <div className="mt-3 flex gap-2">
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => openEditItem(item)}>
                          Editar
                        </Button>
                        <Button size="sm" variant="secondary" className="flex-1" onClick={() => openEntry({ itemId: item.id })}>
                          Entrada
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Estoque (baixa)</TableHead>
                        <TableHead>Saldo</TableHead>
                        <TableHead>Mínimo</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredItems.map((item) => {
                        const below = item.minStock > 0 && item.quantityOnHand < item.minStock;
                        const strengthText = formatPharmacyStrength(
                          item.strengthValue,
                          item.strengthUnit,
                          item.strength,
                        );
                        return (
                          <TableRow key={item.id} className="hover:bg-muted/40">
                            <TableCell>
                              <div className="font-medium">{item.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {[
                                  item.activeIngredient,
                                  formatPharmacyFormLabel(item.form) || null,
                                  strengthText,
                                ]
                                  .filter(Boolean)
                                  .join(" · ") || "—"}
                              </div>
                            </TableCell>
                            <TableCell>{formatStockUnitLabel(item.unit)}</TableCell>
                            <TableCell>
                              <span className={below ? "font-medium text-amber-700" : ""}>
                                {item.quantityOnHand} {formatStockUnitLabel(item.unit)}
                              </span>
                            </TableCell>
                            <TableCell>{item.minStock}</TableCell>
                            <TableCell>
                              <div className="flex flex-wrap gap-1">
                                {item.active ? (
                                  <Badge variant="outline">Ativo</Badge>
                                ) : (
                                  <Badge variant="secondary">Inativo</Badge>
                                )}
                                {item.controlled ? <Badge variant="destructive">Controlado</Badge> : null}
                                {below ? (
                                  <Badge className="bg-amber-100 text-amber-900 hover:bg-amber-100">
                                    Abaixo do mínimo
                                  </Badge>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-right space-x-2">
                              <Button size="sm" variant="outline" onClick={() => openEditItem(item)}>
                                Editar
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => openEntry({ itemId: item.id })}>
                                Entrada
                              </Button>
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
        </TabsContent>

        <TabsContent value="casa" className="space-y-3">
          {orgLotsQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <LoadingBlock />
            </div>
          ) : orgLots.length === 0 ? (
            <EmptyPanel
              title="Nenhum lote no estoque da casa"
              text="Registre uma entrada para começar a controlar validade e saldo."
              actionLabel="Registrar entrada"
              onAction={() => openEntry()}
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {orgLots.map((lot) => (
                  <div key={lot.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{lot.itemName}</p>
                        <p className="text-xs text-muted-foreground">Lote {lot.lotCode || "—"}</p>
                      </div>
                      <p className="text-sm font-semibold">{lot.quantityOnHand}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ExpiryBadge value={lot.expiryDate} />
                      <Badge variant="secondary" className="font-normal">
                        {SOURCE_LABELS[lot.source] || lot.source}
                      </Badge>
                    </div>
                    <div className="mt-3">{renderLotActions(lot)}</div>
                  </div>
                ))}
              </div>
              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Item</TableHead>
                        <TableHead>Lote</TableHead>
                        <TableHead>Validade</TableHead>
                        <TableHead>Saldo</TableHead>
                        <TableHead>Origem</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orgLots.map((lot) => (
                        <TableRow key={lot.id} className="hover:bg-muted/40">
                          <TableCell className="font-medium">{lot.itemName}</TableCell>
                          <TableCell>{lot.lotCode || "—"}</TableCell>
                          <TableCell>
                            <ExpiryBadge value={lot.expiryDate} />
                          </TableCell>
                          <TableCell>{lot.quantityOnHand}</TableCell>
                          <TableCell>{SOURCE_LABELS[lot.source] || lot.source}</TableCell>
                          <TableCell className="text-right">{renderLotActions(lot)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="caixas" className="space-y-3">
          <div className="flex flex-col gap-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:flex-row sm:items-end sm:p-4">
            <div className="w-full space-y-1 sm:max-w-[280px]">
              <Label>Paciente</Label>
              <Select value={residentFilter} onValueChange={setResidentFilter}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Todos" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos</SelectItem>
                  {residents.map((resident) => (
                    <SelectItem key={resident.id} value={String(resident.id)}>
                      {resident.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button
              variant="secondary"
              className="w-full sm:w-auto"
              onClick={() =>
                openEntry({
                  scope: "resident",
                  residentId: residentFilter !== "all" ? Number(residentFilter) : undefined,
                })
              }
            >
              Entrada na caixa
            </Button>
          </div>

          {residentLotsQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <LoadingBlock />
            </div>
          ) : residentLots.length === 0 ? (
            <EmptyPanel
              title="Nenhum lote nas caixas"
              text="Registre uma entrada na caixa do residente para acompanhar o estoque individual."
              actionLabel="Entrada na caixa"
              onAction={() =>
                openEntry({
                  scope: "resident",
                  residentId: residentFilter !== "all" ? Number(residentFilter) : undefined,
                })
              }
            />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {residentLots.map((lot) => (
                  <div key={lot.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold">{lot.residentName || "—"}</p>
                        <p className="text-sm text-foreground">{lot.itemName}</p>
                        <p className="text-xs text-muted-foreground">Lote {lot.lotCode || "—"}</p>
                      </div>
                      <p className="text-sm font-semibold">{lot.quantityOnHand}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2">
                      <ExpiryBadge value={lot.expiryDate} />
                      <Badge variant="secondary" className="font-normal">
                        {SOURCE_LABELS[lot.source] || lot.source}
                      </Badge>
                    </div>
                    <div className="mt-3">{renderLotActions(lot)}</div>
                  </div>
                ))}
              </div>
              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Paciente</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Lote</TableHead>
                        <TableHead>Validade</TableHead>
                        <TableHead>Saldo</TableHead>
                        <TableHead>Origem</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {residentLots.map((lot) => (
                        <TableRow key={lot.id} className="hover:bg-muted/40">
                          <TableCell>{lot.residentName || "—"}</TableCell>
                          <TableCell className="font-medium">{lot.itemName}</TableCell>
                          <TableCell>{lot.lotCode || "—"}</TableCell>
                          <TableCell>
                            <ExpiryBadge value={lot.expiryDate} />
                          </TableCell>
                          <TableCell>{lot.quantityOnHand}</TableCell>
                          <TableCell>{SOURCE_LABELS[lot.source] || lot.source}</TableCell>
                          <TableCell className="text-right">{renderLotActions(lot)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="movimentos" className="space-y-3">
          <div className="space-y-3 rounded-2xl border border-border/60 bg-card p-3 shadow-sm sm:p-4">
            <div className="flex items-center gap-2">
              <Search className="h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Buscar por item, lote, paciente ou motivo..."
                value={movementSearch}
                onChange={(event) => setMovementSearch(event.target.value)}
                className="border-0 bg-transparent px-0 focus-visible:ring-0"
              />
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <Select value={movementType} onValueChange={setMovementType}>
                <SelectTrigger>
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os tipos</SelectItem>
                  <SelectItem value="in">Entrada</SelectItem>
                  <SelectItem value="out">Saída</SelectItem>
                  <SelectItem value="adjust">Ajuste</SelectItem>
                  <SelectItem value="waste">Descarte</SelectItem>
                </SelectContent>
              </Select>
              <Select value={movementScope} onValueChange={setMovementScope}>
                <SelectTrigger>
                  <SelectValue placeholder="Escopo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Todos os escopos</SelectItem>
                  <SelectItem value="org">Casa</SelectItem>
                  <SelectItem value="resident">Residente</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {movementsQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <LoadingBlock />
            </div>
          ) : movements.length === 0 ? (
            <EmptyPanel
              title="Nenhum movimento registrado"
              text="Entradas, saídas, ajustes e descartes aparecerão aqui."
              icon={ArrowDownUp}
            />
          ) : filteredMovements.length === 0 ? (
            <EmptyPanel title="Nenhum resultado" text="Ajuste a busca ou os filtros de movimentos." icon={ArrowDownUp} />
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {filteredMovements.map((move) => (
                  <div key={move.id} className="rounded-xl border border-border bg-card p-3 shadow-sm">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs text-muted-foreground">{formatDateTime(move.occurredAt)}</p>
                        <p className="mt-1 font-semibold">{move.itemName}</p>
                        <p className="text-xs text-muted-foreground">{move.lotCode || "—"}</p>
                      </div>
                      <p
                        className={cn(
                          "text-sm font-semibold",
                          move.quantity < 0 || move.type === "out" || move.type === "waste"
                            ? "text-rose-600"
                            : "text-emerald-600",
                        )}
                      >
                        {move.quantity > 0 && move.type === "in" ? `+${move.quantity}` : move.quantity}
                      </p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{MOVE_LABELS[move.type] || move.type}</Badge>
                      <Badge variant="outline">
                        {move.scope === "resident" ? move.residentName || "Residente" : "Casa"}
                      </Badge>
                      {move.stockShortage ? <Badge variant="destructive">Falta</Badge> : null}
                    </div>
                    {move.reason ? (
                      <p className="mt-2 text-xs text-muted-foreground">{move.reason}</p>
                    ) : null}
                  </div>
                ))}
              </div>
              <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead>Quando</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead>Qtd</TableHead>
                        <TableHead>Escopo</TableHead>
                        <TableHead>Obs.</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMovements.map((move) => (
                        <TableRow key={move.id} className="hover:bg-muted/40">
                          <TableCell>{formatDateTime(move.occurredAt)}</TableCell>
                          <TableCell>
                            <div className="flex items-center gap-1">
                              {MOVE_LABELS[move.type] || move.type}
                              {move.stockShortage ? (
                                <Badge variant="destructive" className="text-[10px]">
                                  Falta
                                </Badge>
                              ) : null}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div>{move.itemName}</div>
                            <div className="text-xs text-muted-foreground">{move.lotCode || ""}</div>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "font-medium",
                              move.quantity < 0 || move.type === "out" || move.type === "waste"
                                ? "text-rose-600"
                                : move.type === "in"
                                  ? "text-emerald-600"
                                  : undefined,
                            )}
                          >
                            {move.type === "in" && move.quantity > 0 ? `+${move.quantity}` : move.quantity}
                          </TableCell>
                          <TableCell>
                            {move.scope === "resident" ? move.residentName || "Residente" : "Casa"}
                          </TableCell>
                          <TableCell className="max-w-[240px] truncate text-sm text-muted-foreground">
                            {move.reason || "—"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="alertas" className="space-y-4">
          {alertsQuery.isLoading ? (
            <div className="overflow-hidden rounded-xl border border-border bg-card">
              <LoadingBlock />
            </div>
          ) : alertCount === 0 ? (
            <EmptyPanel
              title="Nenhum alerta no momento"
              text="Estoque e validades estão sob controle."
              icon={CheckCircle2}
            />
          ) : (
            <>
              {(alerts?.belowMinimum.length ?? 0) > 0 ? (
                <div className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-900">
                        <AlertTriangle className="h-4 w-4" /> Abaixo do mínimo
                      </h3>
                      <p className="mt-1 text-xs text-amber-800/80">
                        {alerts!.belowMinimum.length} item(ns) precisam de reposição.
                      </p>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {alerts!.belowMinimum.map((row) => (
                      <div
                        key={row.itemId}
                        className="flex flex-col gap-2 rounded-xl border border-amber-200/80 bg-background/70 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium text-foreground">{row.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {row.quantityOnHand} {formatStockUnitLabel(row.unit)} · mínimo {row.minStock}
                          </p>
                        </div>
                        <Button size="sm" variant="outline" onClick={() => openEntry({ itemId: row.itemId })}>
                          Registrar entrada
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {(alerts?.expiringSoon.length ?? 0) > 0 ? (
                <div className="space-y-3 rounded-2xl border border-orange-200 bg-orange-50/60 p-4">
                  <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-orange-900">
                      <Clock3 className="h-4 w-4" /> A vencer (≤ 30 dias)
                    </h3>
                    <p className="mt-1 text-xs text-orange-800/80">
                      {alerts!.expiringSoon.length} lote(s) próximos do vencimento.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {alerts!.expiringSoon.map((row) => (
                      <div
                        key={row.lotId}
                        className="flex flex-col gap-2 rounded-xl border border-orange-200/80 bg-background/70 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium text-foreground">{row.itemName}</p>
                          <p className="text-xs text-muted-foreground">
                            Lote {row.lotCode || "—"} · {formatDate(row.expiryDate)} · {row.quantityOnHand} un. ·{" "}
                            {row.scope === "resident" ? row.residentName || "residente" : "casa"}
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActiveTab(row.scope === "resident" ? "caixas" : "casa")}
                        >
                          Ver estoque
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              {(alerts?.expired.length ?? 0) > 0 ? (
                <div className="space-y-3 rounded-2xl border border-rose-200 bg-rose-50/60 p-4">
                  <div>
                    <h3 className="text-sm font-semibold text-rose-900">Vencidos</h3>
                    <p className="mt-1 text-xs text-rose-800/80">
                      {alerts!.expired.length} lote(s) precisam de descarte ou ajuste.
                    </p>
                  </div>
                  <div className="space-y-2">
                    {alerts!.expired.map((row) => (
                      <div
                        key={row.lotId}
                        className="flex flex-col gap-2 rounded-xl border border-rose-200/80 bg-background/70 px-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                      >
                        <div>
                          <p className="text-sm font-medium text-foreground">{row.itemName}</p>
                          <p className="text-xs text-muted-foreground">
                            Lote {row.lotCode || "—"} · {formatDate(row.expiryDate)} · {row.quantityOnHand} un.
                          </p>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => setActiveTab(row.scope === "resident" ? "caixas" : "casa")}
                        >
                          Ir para lote
                        </Button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </>
          )}
        </TabsContent>
      </Tabs>

      <Dialog open={itemDialogOpen} onOpenChange={setItemDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingItem ? "Editar item" : "Novo item"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              saveItem.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Nome *</Label>
              <Input value={itemForm.name} onChange={(e) => setItemForm((s) => ({ ...s, name: e.target.value }))} />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Princípio ativo</Label>
                <Input
                  value={itemForm.activeIngredient}
                  onChange={(e) => setItemForm((s) => ({ ...s, activeIngredient: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Forma farmacêutica</Label>
                <Select
                  value={itemForm.form || "__none__"}
                  onValueChange={(v) =>
                    setItemForm((s) => ({ ...s, form: v === "__none__" ? "" : (v as PharmacyForm) }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">—</SelectItem>
                    {PHARMACY_FORM_VALUES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {PHARMACY_FORM_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label>Concentração (identidade clínica)</Label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <Input
                  type="number"
                  min={0.001}
                  step="any"
                  placeholder="Ex.: 500"
                  value={itemForm.strengthValue}
                  onChange={(e) => setItemForm((s) => ({ ...s, strengthValue: e.target.value }))}
                />
                <Select
                  value={itemForm.strengthUnit || "__none__"}
                  onValueChange={(v) =>
                    setItemForm((s) => ({
                      ...s,
                      strengthUnit: v === "__none__" ? "" : (v as StrengthUnit),
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Unidade" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none__">—</SelectItem>
                    {STRENGTH_UNIT_VALUES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {STRENGTH_UNIT_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">Opcional. Não entra no cálculo de estoque.</p>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Unidade do estoque (baixa) *</Label>
                <Select
                  value={itemForm.unit}
                  onValueChange={(v) => setItemForm((s) => ({ ...s, unit: v as StockUnit }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STOCK_UNIT_VALUES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {STOCK_UNIT_LABELS[value]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  Estoque e doses baixam nesta unidade. Ex.: xarope → ml; comprimido → cp.
                </p>
              </div>
              <div className="space-y-1">
                <Label>Estoque mínimo</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={itemForm.minStock}
                  onChange={(e) => setItemForm((s) => ({ ...s, minStock: e.target.value }))}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-6">
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={itemForm.controlled}
                  onCheckedChange={(checked) => setItemForm((s) => ({ ...s, controlled: checked }))}
                />
                Controlado
              </label>
              <label className="flex items-center gap-2 text-sm">
                <Switch
                  checked={itemForm.active}
                  onCheckedChange={(checked) => setItemForm((s) => ({ ...s, active: checked }))}
                />
                Ativo
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setItemDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveItem.isPending}>
                {saveItem.isPending ? "Salvando..." : "Salvar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={entryDialogOpen} onOpenChange={setEntryDialogOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Nova entrada</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              createEntry.mutate();
            }}
          >
            <div className="space-y-1">
              <Label>Item *</Label>
              <Select value={entryForm.itemId} onValueChange={(v) => setEntryForm((s) => ({ ...s, itemId: v }))}>
                <SelectTrigger>
                  <SelectValue placeholder="Selecionar" />
                </SelectTrigger>
                <SelectContent>
                  {items
                    .filter((item) => item.active)
                    .map((item) => (
                      <SelectItem key={item.id} value={String(item.id)}>
                        {formatPharmacyItemLabel(item)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Escopo</Label>
                <Select
                  value={entryForm.scope}
                  onValueChange={(v) =>
                    setEntryForm((s) => ({
                      ...s,
                      scope: v,
                      source: v === "resident" ? "family" : "purchase",
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="org">Estoque da casa</SelectItem>
                    <SelectItem value="resident">Caixa do residente</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label>Origem</Label>
                <Select value={entryForm.source} onValueChange={(v) => setEntryForm((s) => ({ ...s, source: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="purchase">Compra</SelectItem>
                    <SelectItem value="family">Família</SelectItem>
                    <SelectItem value="donation">Doação</SelectItem>
                    <SelectItem value="other">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            {entryForm.scope === "resident" ? (
              <div className="space-y-1">
                <Label>Paciente *</Label>
                <Select
                  value={entryForm.residentId}
                  onValueChange={(v) => setEntryForm((s) => ({ ...s, residentId: v }))}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Selecionar paciente" />
                  </SelectTrigger>
                  <SelectContent>
                    {residents.map((resident) => (
                      <SelectItem key={resident.id} value={String(resident.id)}>
                        {resident.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Quantidade *</Label>
                <Input
                  type="number"
                  min={0.01}
                  step="0.01"
                  value={entryForm.quantity}
                  onChange={(e) => setEntryForm((s) => ({ ...s, quantity: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Lote</Label>
                <Input
                  value={entryForm.lotCode}
                  onChange={(e) => setEntryForm((s) => ({ ...s, lotCode: e.target.value }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Validade</Label>
                <Input
                  type="date"
                  value={entryForm.expiryDate}
                  onChange={(e) => setEntryForm((s) => ({ ...s, expiryDate: e.target.value }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Observações</Label>
              <Textarea
                rows={2}
                value={entryForm.notes}
                onChange={(e) => setEntryForm((s) => ({ ...s, notes: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEntryDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={createEntry.isPending}>
                {createEntry.isPending ? "Registrando..." : "Registrar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={adjustDialogOpen} onOpenChange={setAdjustDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{adjustForm.type === "waste" ? "Descarte" : "Ajuste de lote"}</DialogTitle>
          </DialogHeader>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              adjustLot.mutate();
            }}
          >
            <p className="text-sm text-muted-foreground">
              {selectedLot?.itemName} · lote {selectedLot?.lotCode || "—"} · saldo {selectedLot?.quantityOnHand}
            </p>
            <div className="space-y-1">
              <Label>
                {adjustForm.type === "waste"
                  ? "Quantidade a descartar *"
                  : "Delta (positivo adiciona, negativo remove) *"}
              </Label>
              <Input
                type="number"
                step="0.01"
                value={adjustForm.quantityDelta}
                onChange={(e) => setAdjustForm((s) => ({ ...s, quantityDelta: e.target.value }))}
              />
            </div>
            <div className="space-y-1">
              <Label>Motivo</Label>
              <Textarea
                rows={2}
                value={adjustForm.reason}
                onChange={(e) => setAdjustForm((s) => ({ ...s, reason: e.target.value }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setAdjustDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={adjustLot.isPending}>
                {adjustLot.isPending ? "Confirmando..." : "Confirmar"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {confirmDialog}
    </div>
  );
}
