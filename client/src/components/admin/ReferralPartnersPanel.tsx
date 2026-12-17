import { useMemo, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link } from "wouter";
import { Check, Copy, Eye, Megaphone, Pencil, Plus, Power } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

type ReferralPartnerRow = {
  id: number;
  name: string;
  code: string;
  active: boolean;
  notes?: string | null;
  createdAt?: string;
  signupCount: number;
};

type ReferralPartnerDetail = ReferralPartnerRow & {
  organizations: Array<{
    id: number;
    name: string;
    cnpj?: string | null;
    email?: string | null;
    phone?: string | null;
    status?: string | null;
    lifecycleStage?: string | null;
    referralCode?: string | null;
    createdAt?: string | null;
  }>;
};

function normalizeCodeInput(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "")
    .slice(0, 40);
}

function buildReferralLink(code: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/cadastro?ref=${encodeURIComponent(code)}`;
}

export function ReferralPartnersPanel() {
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [editPartner, setEditPartner] = useState<ReferralPartnerRow | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [form, setForm] = useState({ name: "", code: "", notes: "", active: true });

  const partnersQuery = useQuery<ReferralPartnerRow[]>({
    queryKey: ["/api/admin/referral-partners"],
    queryFn: async () => {
      const res = await fetch("/api/admin/referral-partners", { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar influenciadores.");
      return res.json();
    },
  });

  const detailQuery = useQuery<ReferralPartnerDetail>({
    queryKey: ["/api/admin/referral-partners", detailId],
    queryFn: async () => {
      const res = await fetch(`/api/admin/referral-partners/${detailId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar detalhe.");
      return res.json();
    },
    enabled: detailId != null,
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/admin/referral-partners", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          code: normalizeCodeInput(form.code),
          notes: form.notes.trim() || null,
          active: form.active,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.message || "Erro ao criar.");
      return payload;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/referral-partners"] });
      setShowCreate(false);
      setForm({ name: "", code: "", notes: "", active: true });
      toast({ title: "Influenciador criado" });
    },
    onError: (error: Error) => {
      toast({ title: "Não foi possível criar", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editPartner) throw new Error("Influenciador inválido.");
      const res = await fetch(`/api/admin/referral-partners/${editPartner.id}`, {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          notes: form.notes.trim() || null,
          active: form.active,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.message || "Erro ao atualizar.");
      return payload;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/admin/referral-partners"] });
      if (detailId != null) {
        queryClient.invalidateQueries({ queryKey: ["/api/admin/referral-partners", detailId] });
      }
      setEditPartner(null);
      toast({ title: "Influenciador atualizado" });
    },
    onError: (error: Error) => {
      toast({ title: "Não foi possível salvar", description: error.message, variant: "destructive" });
    },
  });

  const partners = partnersQuery.data ?? [];
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return partners;
    return partners.filter((p) =>
      p.name.toLowerCase().includes(term) || p.code.toLowerCase().includes(term),
    );
  }, [partners, search]);

  const totalSignups = partners.reduce((sum, p) => sum + (p.signupCount || 0), 0);

  async function copyLink(code: string) {
    const link = buildReferralLink(code);
    try {
      await navigator.clipboard.writeText(link);
      setCopiedCode(code);
      toast({ title: "Link copiado", description: link });
      window.setTimeout(() => setCopiedCode((current) => (current === code ? null : current)), 2000);
    } catch {
      toast({ title: "Não foi possível copiar", description: link, variant: "destructive" });
    }
  }

  function openEdit(partner: ReferralPartnerRow) {
    setEditPartner(partner);
    setForm({
      name: partner.name,
      code: partner.code,
      notes: partner.notes || "",
      active: partner.active !== false,
    });
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Influenciadores</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {partners.length}
          </p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Ativos</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {partners.filter((p) => p.active !== false).length}
          </p>
        </div>
        <div className="rounded-2xl border border-border/60 bg-card/80 px-4 py-4">
          <p className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">Signups atribuídos</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight" style={{ fontFamily: "var(--font-display)" }}>
            {totalSignups}
          </p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome ou código..."
          className="h-10 max-w-md rounded-xl"
        />
        <Button
          className="h-10 gap-2 rounded-xl"
          onClick={() => {
            setForm({ name: "", code: "", notes: "", active: true });
            setShowCreate(true);
          }}
        >
          <Plus className="h-4 w-4" />
          Novo influenciador
        </Button>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
        <div className="grid grid-cols-[1.4fr_0.9fr_0.6fr_0.7fr_auto] gap-3 border-b border-border/60 bg-muted/30 px-4 py-3 text-[11px] font-medium uppercase tracking-[0.08em] text-muted-foreground">
          <span>Influenciador</span>
          <span>Código / link</span>
          <span>Status</span>
          <span>Signups</span>
          <span className="text-right">Ações</span>
        </div>
        {partnersQuery.isLoading ? (
          <p className="px-4 py-8 text-sm text-muted-foreground">Carregando...</p>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
            <Megaphone className="h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm font-medium text-foreground">Nenhum influenciador ainda</p>
            <p className="max-w-sm text-xs text-muted-foreground">
              Crie um código e compartilhe o link `/cadastro?ref=codigo` para rastrear de onde vieram os signups.
            </p>
          </div>
        ) : (
          filtered.map((partner) => (
            <div
              key={partner.id}
              className="grid grid-cols-[1.4fr_0.9fr_0.6fr_0.7fr_auto] items-center gap-3 border-b border-border/40 px-4 py-3 last:border-b-0"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{partner.name}</p>
                {partner.notes ? (
                  <p className="mt-0.5 truncate text-xs text-muted-foreground">{partner.notes}</p>
                ) : null}
              </div>
              <div className="min-w-0">
                <p className="font-mono text-sm text-foreground">{partner.code}</p>
                <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                  /cadastro?ref={partner.code}
                </p>
              </div>
              <div>
                <Badge
                  variant="outline"
                  className={cn(
                    partner.active !== false
                      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border-slate-200 bg-slate-50 text-slate-600",
                  )}
                >
                  {partner.active !== false ? "Ativo" : "Inativo"}
                </Badge>
              </div>
              <div>
                <span className="text-sm font-semibold tabular-nums text-foreground">{partner.signupCount}</span>
              </div>
              <div className="flex items-center justify-end gap-1">
                <Button variant="ghost" size="icon" className="h-8 w-8" title="Copiar link" onClick={() => void copyLink(partner.code)}>
                  {copiedCode === partner.code ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8" title="Ver signups" onClick={() => setDetailId(partner.id)}>
                  <Eye className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-8 w-8" title="Editar" onClick={() => openEdit(partner)}>
                  <Pencil className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Novo influenciador</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nome</Label>
              <Input className="mt-1.5" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Ex: Maria Influencer" />
            </div>
            <div>
              <Label>Código do link</Label>
              <Input
                className="mt-1.5 font-mono"
                value={form.code}
                onChange={(e) => setForm({ ...form, code: normalizeCodeInput(e.target.value) })}
                placeholder="Ex: maria"
              />
              <p className="mt-1 text-xs text-muted-foreground">
                Link: /cadastro?ref={form.code || "codigo"}
              </p>
            </div>
            <div>
              <Label>Notas (opcional)</Label>
              <Textarea className="mt-1.5" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
              <div>
                <p className="text-sm font-medium">Ativo</p>
                <p className="text-xs text-muted-foreground">Códigos inativos não atribuem novos signups.</p>
              </div>
              <Switch checked={form.active} onCheckedChange={(active) => setForm({ ...form, active })} />
            </div>
            <Button
              className="w-full"
              disabled={createMutation.isPending || form.name.trim().length < 2 || form.code.trim().length < 2}
              onClick={() => createMutation.mutate()}
            >
              {createMutation.isPending ? "Criando..." : "Criar influenciador"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(editPartner)} onOpenChange={(open) => !open && setEditPartner(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Editar influenciador</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Nome</Label>
              <Input className="mt-1.5" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div>
              <Label>Código</Label>
              <Input className="mt-1.5 font-mono" value={form.code} disabled />
              <p className="mt-1 text-xs text-muted-foreground">O código não muda depois de criado (links já compartilhados).</p>
            </div>
            <div>
              <Label>Notas</Label>
              <Textarea className="mt-1.5" value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={3} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
              <div className="flex items-center gap-2">
                <Power className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Ativo</p>
                  <p className="text-xs text-muted-foreground">Desative para parar novas atribuições.</p>
                </div>
              </div>
              <Switch checked={form.active} onCheckedChange={(active) => setForm({ ...form, active })} />
            </div>
            <Button className="w-full" disabled={updateMutation.isPending || form.name.trim().length < 2} onClick={() => updateMutation.mutate()}>
              {updateMutation.isPending ? "Salvando..." : "Salvar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Sheet open={detailId != null} onOpenChange={(open) => !open && setDetailId(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
          <SheetHeader>
            <SheetTitle>
              {detailQuery.data?.name || "Influenciador"}
            </SheetTitle>
          </SheetHeader>
          {detailQuery.isLoading ? (
            <p className="mt-6 text-sm text-muted-foreground">Carregando...</p>
          ) : detailQuery.data ? (
            <div className="mt-6 space-y-4">
              <div className="rounded-2xl border border-border/60 bg-muted/20 p-4">
                <p className="font-mono text-sm">{detailQuery.data.code}</p>
                <p className="mt-1 text-xs text-muted-foreground">{buildReferralLink(detailQuery.data.code)}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant="outline">{detailQuery.data.signupCount} signup{detailQuery.data.signupCount === 1 ? "" : "s"}</Badge>
                  <Badge variant="outline">{detailQuery.data.active !== false ? "Ativo" : "Inativo"}</Badge>
                  <Button size="sm" variant="outline" className="h-7 gap-1" onClick={() => void copyLink(detailQuery.data.code)}>
                    <Copy className="h-3.5 w-3.5" /> Copiar link
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <p className="text-sm font-semibold">Organizações indicadas</p>
                {detailQuery.data.organizations.length === 0 ? (
                  <p className="text-sm text-muted-foreground">Nenhum signup atribuído ainda.</p>
                ) : (
                  detailQuery.data.organizations.map((org) => (
                    <Link
                      key={org.id}
                      href={`/admin/orgs/${org.id}`}
                      className="block rounded-xl border border-border/60 bg-card px-3 py-3 transition hover:border-primary/30 hover:bg-muted/20"
                    >
                      <p className="text-sm font-semibold text-foreground">{org.name}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {org.cnpj || "sem CNPJ"}
                        {" · "}
                        {org.lifecycleStage || "—"}
                        {org.createdAt ? ` · ${new Date(org.createdAt).toLocaleDateString("pt-BR")}` : ""}
                      </p>
                    </Link>
                  ))
                )}
              </div>
            </div>
          ) : (
            <p className="mt-6 text-sm text-muted-foreground">Não foi possível carregar o detalhe.</p>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}
