import { useMutation, useQuery } from "@tanstack/react-query";
import { Gift, Loader2, Power } from "lucide-react";
import { queryClient } from "@/lib/queryClient";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

type PromoCampaignStatus = {
  id?: number;
  key: string;
  active: boolean;
  campaignActive: boolean;
  remaining: number;
  limit: number;
  consumed: number;
  reserved: number;
  firstMonthPriceCents: number;
  firstMonthPriceLabel: string;
  regularPriceCents: number | null;
  regularPriceLabel: string | null;
  activatedAt: string | null;
  stripeCouponId?: string | null;
};

export function PromoCampaignPanel() {
  const { toast } = useToast();

  const campaignQuery = useQuery<PromoCampaignStatus>({
    queryKey: ["/api/admin/promo-campaigns/first-month"],
    queryFn: async () => {
      const res = await fetch("/api/admin/promo-campaigns/first-month", { credentials: "include" });
      if (!res.ok) throw new Error("Erro ao carregar campanha.");
      return res.json();
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (active: boolean) => {
      const res = await fetch("/api/admin/promo-campaigns/first-month", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok) throw new Error(payload?.message || "Erro ao atualizar campanha.");
      return payload as PromoCampaignStatus;
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["/api/admin/promo-campaigns/first-month"], data);
      void queryClient.invalidateQueries({ queryKey: ["/api/public/promo-status"] });
      toast({
        title: data.campaignActive ? "Promo ativada" : "Promo desativada",
        description: data.campaignActive
          ? `Novos cadastros entram no R$1 no 1º mês até ${data.limit} pagamentos.`
          : "Novos cadastros voltam ao trial de 7 dias.",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Não foi possível atualizar", description: error.message, variant: "destructive" });
    },
  });

  const data = campaignQuery.data;
  const used = (data?.consumed ?? 0) + (data?.reserved ?? 0);
  const limit = data?.limit ?? 50;
  const progress = Math.min(100, Math.round((used / Math.max(limit, 1)) * 100));

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-border/60 bg-card/80 p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-sm font-semibold text-foreground">
              <Gift className="h-4 w-4 text-[#0B5CAB]" />
              Promo R$1 no 1º mês
            </div>
            <p className="max-w-2xl text-sm leading-6 text-muted-foreground">
              Enquanto estiver ativa e houver vagas, o cadastro public <strong>não libera trial de 7 dias</strong>.
              O cliente precisa pagar R$1 no cartão (1ª mensalidade) para liberar o acesso. Depois disso, cobra o valor cheio.
            </p>
            <div className="flex flex-wrap gap-2">
              <Badge variant={data?.campaignActive ? "default" : "secondary"}>
                {data?.campaignActive ? "Campanha ligada" : "Campanha desligada"}
              </Badge>
              <Badge variant="outline">
                {data?.consumed ?? 0} pagas · {data?.reserved ?? 0} reservadas · {data?.remaining ?? 0} livres
              </Badge>
              {data?.regularPriceLabel ? (
                <Badge variant="outline">Depois: {data.regularPriceLabel}/mês</Badge>
              ) : null}
            </div>
          </div>

          <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background/80 px-4 py-3">
            <div className="text-right">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Ativar promoção</p>
              <p className="text-sm font-medium text-foreground">
                {toggleMutation.isPending ? "Salvando..." : data?.campaignActive ? "Oferta no ar" : "Modo trial normal"}
              </p>
            </div>
            <Switch
              checked={Boolean(data?.campaignActive)}
              disabled={campaignQuery.isLoading || toggleMutation.isPending}
              onCheckedChange={(checked) => toggleMutation.mutate(checked)}
            />
          </div>
        </div>

        <div className="mt-5 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <span>Progresso das 50 vagas</span>
            <span>{used}/{limit}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all",
                progress >= 100 ? "bg-rose-500" : "bg-[#0B5CAB]",
              )}
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1.5"
            disabled={campaignQuery.isFetching}
            onClick={() => campaignQuery.refetch()}
          >
            {campaignQuery.isFetching ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Power className="h-3.5 w-3.5" />}
            Atualizar
          </Button>
          {data?.activatedAt ? (
            <span className="text-xs text-muted-foreground">
              Ativada em {new Date(data.activatedAt).toLocaleString("pt-BR")}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
