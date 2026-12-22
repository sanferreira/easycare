import { Switch, Route, Redirect } from "wouter";
import { queryClient } from "./lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppShell } from "@/components/AppShell";
import { useAuth } from "@/hooks/use-auth";
import { useEnvironmentSettings } from "@/hooks/use-environment-settings";
import { canAccessRoute } from "@/lib/permissions";

// Pages
import LandingPage from "@/pages/LandingPage";
import PremiumLandingPage from "@/pages/PremiumLandingPage";
import Login from "@/pages/Login";
import Signup from "@/pages/Signup";
import ForgotPassword from "@/pages/ForgotPassword";
import ResetPassword from "@/pages/ResetPassword";
import { PrivacyPage, TermsPage } from "@/pages/LegalPage";
import Billing from "@/pages/Billing";
import BillingCancel from "@/pages/BillingCancel";
import CheckoutPage from "@/pages/CheckoutPage";
import Onboarding from "@/pages/Onboarding";
import AuditLogs from "@/pages/AuditLogs";
import Dashboard from "@/pages/Dashboard";
import Residents from "@/pages/Residents";
import Staff from "@/pages/Staff";
import Escalas from "@/pages/Escalas";
import Admin from "@/pages/Admin";
import AdminAccount from "@/pages/AdminAccount";
import Prontuario from "@/pages/Prontuario";
import PontoEletronico from "@/pages/PontoEletronico";
import Financeiro from "@/pages/Financeiro";
import Crm from "@/pages/Crm";
import EnvironmentSettings from "@/pages/EnvironmentSettings";
import Farmacia from "@/pages/Farmacia";
import PlanosServico from "@/pages/PlanosServico";
import Processos from "@/pages/Processos";
import Agenda from "@/pages/Agenda";
import Notificacoes from "@/pages/Notificacoes";
import Novidades from "@/pages/Novidades";
import Profile from "@/pages/Profile";
import FamilyPortalInvite from "@/pages/FamilyPortalInvite";
import FamilyPortalLogin from "@/pages/FamilyPortalLogin";
import FamilyPortalHome from "@/pages/FamilyPortalHome";
import NotFound from "@/pages/not-found";
import { CaduSupportChat } from "@/components/CaduSupportChat";
import { CookieConsentBanner } from "@/components/CookieConsentBanner";
import { ThemeProvider } from "@/hooks/use-theme";

function AccessDenied() {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center text-center px-4">
      <div className="h-16 w-16 rounded-2xl flex items-center justify-center mb-4"
        style={{ background: "rgba(239,68,68,0.1)" }}>
        <svg className="h-8 w-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M12 9v2m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z" />
        </svg>
      </div>
      <h2 className="text-xl font-bold text-foreground mb-1">Acesso não autorizado</h2>
      <p className="text-muted-foreground text-sm">Seu perfil não tem permissão para acessar esta página.</p>
    </div>
  );
}

interface PrivateRouteProps {
  component: React.ComponentType;
  superAdminOnly?: boolean;
  allowSuperAdmin?: boolean;
  route?: string;
}

function PrivateRoute({ component: Component, superAdminOnly = false, allowSuperAdmin = false, route }: PrivateRouteProps) {
  const { user, isLoading } = useAuth();
  const { data: environmentSettings, isLoading: isEnvironmentSettingsLoading } = useEnvironmentSettings({
    enabled: !!user && !user?.isSuperAdmin,
  });

  if (isLoading) return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Carregando...
    </div>
  );
  if (!user) return <Redirect to="/login" />;
  if (!user.isSuperAdmin && user.organizationStatus === "restricted") return <Redirect to="/billing" />;
  if (!user.isSuperAdmin && user.organizationStatus === "inactive") return <Redirect to="/billing" />;
  if (!user.isSuperAdmin && !superAdminOnly && isEnvironmentSettingsLoading) return (
    <div className="min-h-screen flex items-center justify-center text-muted-foreground">
      Carregando...
    </div>
  );

  // Super admin só acessa a área admin, exceto módulos explicitamente permitidos
  if (user.isSuperAdmin && !superAdminOnly && !allowSuperAdmin) return <Redirect to="/admin" />;
  if (superAdminOnly && !user.isSuperAdmin) return <Redirect to="/" />;

  // Verificação de permissão por papel
  if (!user.isSuperAdmin && !superAdminOnly && route && !canAccessRoute(user.role, route, environmentSettings?.roleRoutes)) {
    return (
      <AppShell>
        <AccessDenied />
      </AppShell>
    );
  }

  return (
    <AppShell>
      <Component />
    </AppShell>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={LandingPage} />
      {/* <Route path="/premium" component={PremiumLandingPage} /> */}
      <Route path="/login" component={Login} />
      <Route path="/signup" component={Signup} />
      <Route path="/cadastro" component={Signup} />
      <Route path="/esqueci-a-senha" component={ForgotPassword} />
      <Route path="/redefinir-senha" component={ResetPassword} />
      <Route path="/termos" component={TermsPage} />
      <Route path="/privacidade" component={PrivacyPage} />
      <Route path="/billing/cancelar" component={BillingCancel} />
      <Route path="/billing/success" component={Billing} />
      <Route path="/billing" component={Billing} />
      <Route path="/checkout" component={CheckoutPage} />
      <Route path="/onboarding">
        <PrivateRoute component={Onboarding} />
      </Route>
      <Route path="/audit">
        <PrivateRoute component={AuditLogs} route="/audit" allowSuperAdmin />
      </Route>

      <Route path="/app">
        <PrivateRoute component={Dashboard} route="/" />
      </Route>
      <Route path="/residents">
        <PrivateRoute component={Residents} route="/residents" />
      </Route>
      <Route path="/medications">
        <Redirect to="/residents" />
      </Route>
      <Route path="/staff">
        <PrivateRoute component={Staff} route="/staff" />
      </Route>
      <Route path="/escalas">
        <PrivateRoute component={Escalas} route="/escalas" />
      </Route>
      <Route path="/ponto-eletronico">
        <PrivateRoute component={PontoEletronico} route="/ponto-eletronico" />
      </Route>
      <Route path="/occurrences">
        <Redirect to="/residents" />
      </Route>
      <Route path="/prontuario">
        <PrivateRoute component={Prontuario} route="/prontuario" />
      </Route>
      <Route path="/farmacia">
        <PrivateRoute component={Farmacia} route="/farmacia" />
      </Route>
      <Route path="/financeiro">
        <PrivateRoute component={Financeiro} route="/financeiro" />
      </Route>
      <Route path="/planos">
        <PrivateRoute component={PlanosServico} route="/planos" />
      </Route>
      <Route path="/processos">
        <PrivateRoute component={Processos} route="/processos" />
      </Route>
      <Route path="/agenda">
        <PrivateRoute component={Agenda} route="/agenda" />
      </Route>
      <Route path="/crm">
        <PrivateRoute component={Crm} route="/crm" allowSuperAdmin />
      </Route>
      <Route path="/environment">
        <PrivateRoute component={EnvironmentSettings} route="/environment" />
      </Route>
      <Route path="/notificações">
        <PrivateRoute component={Notificacoes} />
      </Route>
      <Route path="/novidades">
        <PrivateRoute component={Novidades} allowSuperAdmin />
      </Route>
      <Route path="/perfil">
        <PrivateRoute component={Profile} allowSuperAdmin />
      </Route>
      <Route path="/admin/orgs/:id">
        <PrivateRoute component={AdminAccount} superAdminOnly />
      </Route>
      <Route path="/admin">
        <PrivateRoute component={Admin} superAdminOnly />
      </Route>

      {/* Family Portal — public routes */}
      <Route path="/portal/convite/:token" component={FamilyPortalInvite} />
      <Route path="/portal" component={FamilyPortalLogin} />
      <Route path="/portal/home" component={FamilyPortalHome} />

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <TooltipProvider>
          <Toaster />
          <Router />
          <CookieConsentBanner />
          <CaduSupportChat />
        </TooltipProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
