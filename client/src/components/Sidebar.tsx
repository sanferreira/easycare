import { Link, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  LayoutDashboard,
  ClipboardCheck,
  ClipboardList,
  Users,
  LogOut,
  Menu,
  Calendar,
  CalendarDays,
  Clock3,
  Building2,
  ShieldAlert,
  UserCheck,
  FileText,
  DollarSign,
  KanbanSquare,
  Rocket,
  SlidersHorizontal,
  Pill,
  Layers,
  ChevronRight,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useEnvironmentSettings } from "@/hooks/use-environment-settings";
import { canAccessRoute, ROLE_LABELS } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
import { NotificationCenter } from "@/components/NotificationCenter";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

type NavGroup = {
  id: string;
  label: string;
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    id: "operacional",
    label: "Operacional",
    items: [
      { href: "/app", label: "Dashboard", icon: LayoutDashboard },
      { href: "/agenda", label: "Agenda", icon: CalendarDays },
      { href: "/staff", label: "Equipe", icon: UserCheck },
      { href: "/escalas", label: "Escalas", icon: Calendar },
      { href: "/ponto-eletronico", label: "Ponto", icon: Clock3 },
    ],
  },
  {
    id: "clinico",
    label: "Clínico",
    items: [
      { href: "/residents", label: "Pacientes", icon: Users },
      { href: "/prontuario", label: "Prontuário", icon: FileText },
      { href: "/farmacia", label: "Farmácia", icon: Pill },
    ],
  },
  {
    id: "financeiro",
    label: "Financeiro",
    items: [
      { href: "/financeiro", label: "Financeiro", icon: DollarSign },
      { href: "/planos", label: "Planos", icon: Layers },
    ],
  },
  {
    id: "comercial",
    label: "Comercial",
    items: [
      { href: "/crm", label: "CRM", icon: KanbanSquare },
      { href: "/processos", label: "Seleção", icon: ClipboardCheck },
    ],
  },
  {
    id: "admin",
    label: "Administração",
    items: [
      { href: "/environment", label: "Ambiente", icon: SlidersHorizontal },
      { href: "/audit", label: "Auditoria", icon: ClipboardList },
    ],
  },
];

const onboardingItem: NavItem = { href: "/onboarding", label: "Primeiros passos", icon: Rocket };

const superAdminItems: NavItem[] = [
  { href: "/admin", label: "Contas", icon: Building2 },
  { href: "/crm", label: "CRM (vagas)", icon: KanbanSquare },
  { href: "/audit", label: "Auditoria", icon: ClipboardList },
  { href: "/novidades", label: "Novidades", icon: Sparkles },
];

const newsItem: NavItem = { href: "/novidades", label: "Novidades", icon: Sparkles };

type OnboardingStatus = {
  completed: number;
  total: number;
  percent: number;
};

function NavLinkItem({
  item,
  active,
  onClose,
}: {
  item: NavItem;
  active: boolean;
  onClose?: () => void;
}) {
  return (
    <Link href={item.href} onClick={onClose}>
      <div
        className={cn("sidebar-nav-item", active && "active")}
        data-testid={`nav-${item.label.toLowerCase()}`}
      >
        <item.icon className="h-4 w-4 shrink-0" />
        <span className="truncate">{item.label}</span>
        {active && <div className="ml-auto h-1.5 w-1.5 rounded-full bg-white/80" />}
      </div>
    </Link>
  );
}

function NavContent({ onClose }: { onClose?: () => void }) {
  const [location] = useLocation();
  const { logout, user } = useAuth();
  const { data: environmentSettings } = useEnvironmentSettings({
    enabled: !!user && !user?.isSuperAdmin,
  });
  const { data: onboardingStatus } = useQuery<OnboardingStatus>({
    queryKey: ["/api/onboarding/status"],
    enabled: !!user && !user.isSuperAdmin && user.role === "admin" && user.organizationStatus === "active",
    staleTime: 30000,
    queryFn: async () => {
      const res = await fetch("/api/onboarding/status", { credentials: "include" });
      if (!res.ok) throw new Error("Falha ao carregar implantação");
      return res.json();
    },
  });

  const isActive = (href: string) =>
    href === "/app" ? location === "/app" : location.startsWith(href);

  const visibleGroups = useMemo(() => {
    if (user?.isSuperAdmin) return [];
    return navGroups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessRoute(user?.role, item.href, environmentSettings?.roleRoutes),
        ),
      }))
      .filter((group) => group.items.length > 0);
  }, [environmentSettings?.roleRoutes, user?.isSuperAdmin, user?.role]);

  const showOnboarding = user?.role === "admin" && !!onboardingStatus && onboardingStatus.percent < 100;
  const roleLabel = user?.role ? (ROLE_LABELS[user.role] ?? user.role) : "";
  const profileActive = location.startsWith("/perfil");

  return (
    <div
      className="easycare-app-sidebar flex h-full flex-col"
      style={{ background: "linear-gradient(180deg, #0D1535 0%, #0A0F2C 100%)" }}
    >
      <div className="border-b border-white/[0.07] px-4 pb-4 pt-5">
        <div className="flex flex-col gap-1.5">
          <img src="/brand/logo-easycare-header.png" alt="EasyCare" className="h-9 w-fit max-w-[168px] object-contain" />
          <p className="text-[10px] uppercase tracking-[0.22em]" style={{ color: "rgba(255,255,255,0.42)" }}>
            Gestão inteligente
          </p>
        </div>

        {user?.organizationName && (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl px-2.5 py-1.5"
            style={{ background: "rgba(31,111,235,0.15)" }}
          >
            <Building2 className="h-3.5 w-3.5 shrink-0" style={{ color: "#22D3EE" }} />
            <p className="truncate text-xs font-medium" style={{ color: "#22D3EE" }}>
              {user.organizationName}
            </p>
          </div>
        )}
        {user?.isSuperAdmin && (
          <div
            className="mt-3 flex items-center gap-2 rounded-xl px-2.5 py-1.5"
            style={{ background: "rgba(251,191,36,0.12)" }}
          >
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-amber-400" />
            <p className="text-xs font-medium text-amber-400">Super Administrador</p>
          </div>
        )}
      </div>

      <nav className="sidebar-nav-scroll flex-1 space-y-3 overflow-y-auto overscroll-contain px-3 py-3">
        {user?.isSuperAdmin ? (
          <div className="space-y-0.5">
            <p
              className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-widest"
              style={{ color: "rgba(251,191,36,0.6)" }}
            >
              Administração
            </p>
            {superAdminItems.map((item) => (
              <NavLinkItem key={item.href} item={item} active={isActive(item.href)} onClose={onClose} />
            ))}
          </div>
        ) : (
          <>
            {showOnboarding ? (
              <div className="space-y-0.5">
                <p
                  className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-widest"
                  style={{ color: "rgba(34,211,238,0.65)" }}
                >
                  Implantação
                </p>
                <NavLinkItem
                  item={onboardingItem}
                  active={isActive(onboardingItem.href)}
                  onClose={onClose}
                />
              </div>
            ) : null}

            <div className="space-y-0.5">
              <p
                className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-widest"
                style={{ color: "rgba(255,255,255,0.28)" }}
              >
                Sistema
              </p>
              <NavLinkItem item={newsItem} active={isActive(newsItem.href)} onClose={onClose} />
            </div>

            {visibleGroups.map((group) => (
              <div key={group.id} className="space-y-0.5">
                <p
                  className="px-2.5 pb-1.5 pt-1 text-[10px] font-semibold uppercase tracking-widest"
                  style={{ color: "rgba(255,255,255,0.28)" }}
                >
                  {group.label}
                </p>
                {group.items.map((item) => (
                  <NavLinkItem
                    key={`${group.id}-${item.href}`}
                    item={item}
                    active={isActive(item.href)}
                    onClose={onClose}
                  />
                ))}
              </div>
            ))}
          </>
        )}
      </nav>

      <div className="space-y-2 border-t border-white/[0.07] px-3 pb-4 pt-3">
        <Link href="/perfil" onClick={onClose}>
          <div
            className={cn(
              "group flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2.5 transition-colors",
              profileActive
                ? "bg-white/10"
                : "hover:bg-white/[0.06]",
            )}
            data-testid="nav-perfil"
          >
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold"
              style={{ background: "linear-gradient(135deg, #1F6FEB, #22D3EE)", color: "#fff" }}
            >
              {user?.isSuperAdmin ? <ShieldAlert className="h-4 w-4" /> : (user?.name?.charAt(0)?.toUpperCase() ?? "U")}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white/90">{user?.name}</p>
              <p className="truncate text-[11px]" style={{ color: "rgba(255,255,255,0.42)" }}>
                {user?.isSuperAdmin ? "Super Admin" : roleLabel}
              </p>
            </div>
            <ChevronRight
              className={cn(
                "h-4 w-4 shrink-0 transition-opacity",
                profileActive ? "opacity-80" : "opacity-35 group-hover:opacity-70",
              )}
              style={{ color: "#fff" }}
            />
          </div>
        </Link>
        <ThemeToggle variant="sidebar" />
        <button
          onClick={() => {
            logout();
            onClose?.();
          }}
          className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-sm transition-colors"
          style={{ color: "rgba(255,255,255,0.45)" }}
          onMouseEnter={(e) => (e.currentTarget.style.color = "#fff")}
          onMouseLeave={(e) => (e.currentTarget.style.color = "rgba(255,255,255,0.45)")}
          data-testid="button-logout"
        >
          <LogOut className="h-4 w-4" />
          Sair
        </button>
      </div>
    </div>
  );
}

export function Sidebar() {
  const [open, setOpen] = useState(false);
  const { user } = useAuth();

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col shadow-2xl md:flex">
        <NavContent />
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <div className="sticky top-0 z-40 flex h-14 items-center gap-3 border-b border-border/70 bg-background/95 px-3 backdrop-blur md:hidden">
          <SheetTrigger asChild>
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-2 border-[#0A0F2C]/15 bg-white text-[#0A0F2C] shadow-sm hover:bg-[#F1F5F9]"
            >
              <Menu className="h-4 w-4" />
              Menu
            </Button>
          </SheetTrigger>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">
              {user?.organizationName ?? "EasyCare"}
            </p>
            <p className="text-[11px] text-muted-foreground">Gestão Inteligente</p>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ThemeToggle />
            <NotificationCenter surface="light" />
          </div>
        </div>
        <SheetContent side="left" className="w-64 border-0 p-0">
          <NavContent onClose={() => setOpen(false)} />
        </SheetContent>
      </Sheet>
    </>
  );
}
