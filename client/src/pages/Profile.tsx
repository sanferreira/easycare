import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Eye, EyeOff, KeyRound, Shield, UserRound } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { ROLE_LABELS } from "@/lib/permissions";
import { useToast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useTheme } from "@/hooks/use-theme";

type ProfileUser = {
  id: number;
  name?: string | null;
  username?: string | null;
  email?: string | null;
  role?: string | null;
  organizationName?: string | null;
  organizationStatus?: string | null;
  isSuperAdmin?: boolean;
};

async function parseJson<T>(res: Response, fallback: string): Promise<T> {
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new Error(typeof data?.message === "string" ? data.message : fallback);
  }
  return data as T;
}

export default function Profile() {
  const { user } = useAuth();
  const { theme } = useTheme();
  const profileUser = (user ?? null) as ProfileUser | null;
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [name, setName] = useState(profileUser?.name ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    setName(profileUser?.name ?? "");
  }, [profileUser?.name]);

  const roleLabel = profileUser?.isSuperAdmin
    ? "Super Admin"
    : profileUser?.role
      ? (ROLE_LABELS[profileUser.role] ?? profileUser.role)
      : "-";

  const updateProfileMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/auth/profile", {
        method: "PATCH",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      return parseJson<{ user: ProfileUser }>(res, "Não foi possível atualizar o perfil.");
    },
    onSuccess: (data) => {
      queryClient.setQueryData(["auth-user"], data.user);
      toast({ title: "Perfil atualizado" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: error.message });
    },
  });

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      if (newPassword !== confirmPassword) {
        throw new Error("A confirmação da nova senha não confere.");
      }
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      return parseJson<{ message?: string }>(res, "Não foi possível alterar a senha.");
    },
    onSuccess: (data) => {
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      toast({ title: data.message || "Senha alterada" });
    },
    onError: (error: Error) => {
      toast({ variant: "destructive", title: error.message });
    },
  });

  if (!profileUser) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-muted/20 p-8 text-center text-sm text-muted-foreground">
        Carregando perfil...
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      <div className="relative rounded-3xl border border-border/50 bg-gradient-to-br from-card via-card to-muted/30 px-5 py-5 sm:px-6 sm:py-6">
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,hsl(var(--primary)/0.08),transparent_55%)]" />
        </div>
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            <div
              className="flex h-14 w-14 items-center justify-center rounded-2xl text-xl font-bold text-white shadow-lg shadow-primary/20"
              style={{ background: "linear-gradient(135deg, #1F6FEB, #22D3EE)" }}
            >
              {profileUser.isSuperAdmin ? <Shield className="h-6 w-6" /> : (profileUser.name?.charAt(0)?.toUpperCase() ?? "U")}
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center gap-1.5 rounded-full border border-border/60 bg-background/70 px-2.5 py-1 text-[11px] font-medium text-muted-foreground backdrop-blur">
                <UserRound className="h-3 w-3" />
                Conta logada
              </div>
              <h1
                className="text-3xl font-semibold tracking-tight text-foreground"
                style={{ fontFamily: "var(--font-display)" }}
              >
                Meu perfil
              </h1>
              <p className="text-sm text-muted-foreground">
                Dados da sua conta e segurança de acesso.
              </p>
            </div>
          </div>
          <Badge variant="outline" className="w-fit rounded-lg">
            {roleLabel}
          </Badge>
        </div>
      </div>

      <Card className="border-border/60 shadow-sm">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Aparência</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-foreground">Tema do sistema</p>
            <p className="text-sm text-muted-foreground">
              Escolha entre o tema claro e o tema escuro. A preferência fica salva neste dispositivo.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {theme === "dark" ? "Escuro" : "Claro"}
            </span>
            <ThemeToggle />
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border/60 shadow-sm">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Informações</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Nome</Label>
              <Input
                className="rounded-lg"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Seu nome"
              />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Usuário</Label>
                <Input className="rounded-lg" value={profileUser.username ?? ""} disabled />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Perfil</Label>
                <Input className="rounded-lg" value={roleLabel} disabled />
              </div>
            </div>
            {profileUser.organizationName && (
              <div className="flex items-center gap-2 rounded-xl border border-border/70 bg-muted/20 px-3 py-2.5 text-sm">
                <Building2 className="h-4 w-4 text-primary" />
                <div className="min-w-0">
                  <p className="truncate font-medium">{profileUser.organizationName}</p>
                  <p className="text-xs text-muted-foreground">Organização vinculada</p>
                </div>
              </div>
            )}
            <div className="flex justify-end">
              <Button
                className="rounded-lg shadow-lg shadow-primary/15"
                disabled={
                  updateProfileMutation.isPending
                  || !name.trim()
                  || name.trim() === (profileUser.name ?? "").trim()
                }
                onClick={() => updateProfileMutation.mutate()}
              >
                {updateProfileMutation.isPending ? "Salvando..." : "Salvar nome"}
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4 w-4 text-muted-foreground" />
              <CardTitle className="text-base">Alterar senha</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Senha atual</Label>
              <div className="relative">
                <Input
                  className="rounded-lg pr-11"
                  type={showCurrentPassword ? "text" : "password"}
                  value={currentPassword}
                  onChange={(event) => setCurrentPassword(event.target.value)}
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  onClick={() => setShowCurrentPassword((current) => !current)}
                  aria-label={showCurrentPassword ? "Ocultar senha atual" : "Mostrar senha atual"}
                >
                  {showCurrentPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Nova senha</Label>
              <div className="relative">
                <Input
                  className="rounded-lg pr-11"
                  type={showNewPassword ? "text" : "password"}
                  value={newPassword}
                  onChange={(event) => setNewPassword(event.target.value)}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  onClick={() => setShowNewPassword((current) => !current)}
                  aria-label={showNewPassword ? "Ocultar nova senha" : "Mostrar nova senha"}
                >
                  {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Confirmar nova senha</Label>
              <div className="relative">
                <Input
                  className="rounded-lg pr-11"
                  type={showConfirmPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(event) => setConfirmPassword(event.target.value)}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition hover:bg-muted hover:text-foreground"
                  onClick={() => setShowConfirmPassword((current) => !current)}
                  aria-label={showConfirmPassword ? "Ocultar confirmação de senha" : "Mostrar confirmação de senha"}
                >
                  {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Use pelo menos 6 caracteres. A senha atual é exigida para confirmar a troca.
            </p>
            <div className="flex justify-end">
              <Button
                className="rounded-lg shadow-lg shadow-primary/15"
                disabled={
                  changePasswordMutation.isPending
                  || currentPassword.length === 0
                  || newPassword.length < 6
                  || confirmPassword.length === 0
                }
                onClick={() => changePasswordMutation.mutate()}
              >
                {changePasswordMutation.isPending ? "Alterando..." : "Alterar senha"}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
