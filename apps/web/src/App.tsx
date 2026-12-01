import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  AD_MODERATOR_ROLES,
  ADMIN_PANEL_ROLES,
  BILLING_EDITOR_ROLES,
  BOARD_MEETING_ROLES,
  FINANCE_ROLES,
  GOVERNANCE_MANAGER_ROLES,
  MAINTENANCE_LOG_VIEWER_ROLES,
  OWNER_PORTAL_ROLES,
  SECURITY_ROLES,
  TICKET_MODERATOR_ROLES,
  VIOLATION_APPROVER_ROLES,
  VEHICLE_ALERT_VIEWER_ROLES,
  type UserRole as Role,
} from '@gsk/shared';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppLayout } from './components/AppLayout';
import { AuthorCredit } from './components/AuthorCredit';
import { DemoBadge } from './components/DemoBadge';
import { FullDemoBadge } from './components/FullDemoBadge';
import { FullDemoHealthGate } from './components/FullDemoFallback';
import { UpdateBanner } from './components/UpdateBanner';
import { InstallPrompt } from './components/InstallPrompt';
import { OfflineBanner } from './components/OfflineBanner';
import { ConsentModal } from './components/ConsentModal';
import { AdsPage } from './pages/AdsPage';
import { AdminDocumentsPage } from './pages/AdminDocumentsPage';
import { AdminPage } from './pages/AdminPage';
import { AdminMaintenancePage } from './pages/AdminMaintenancePage';
import { AdminPollsPage } from './pages/AdminPollsPage';
import { AdminProxiesPage } from './pages/AdminProxiesPage';
import { BillingAdminPage } from './pages/BillingAdminPage';
import { ConsentPage } from './pages/ConsentPage';
import { AdminAdsPage } from './pages/AdminAdsPage';
import { AdminTicketsPage } from './pages/AdminTicketsPage';
import { DashboardPage } from './pages/DashboardPage';
import { FinancePage } from './pages/FinancePage';
import { GskDocumentsPage } from './pages/GskDocumentsPage';
import { InvoicesPage } from './pages/InvoicesPage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { MeterReportsPage } from './pages/MeterReportsPage';
import { MetersPage } from './pages/MetersPage';
import { PollsPage } from './pages/PollsPage';
import { ProfilePage } from './pages/ProfilePage';
import { ProxiesPage } from './pages/ProxiesPage';
import { ProxyVotePage } from './pages/ProxyVotePage';
import { TicketsPage } from './pages/TicketsPage';
import { TargetFundsPage } from './pages/TargetFundsPage';
import { AdminVehicleAlertsPage } from './pages/AdminVehicleAlertsPage';
import { AdminViolationsPage } from './pages/AdminViolationsPage';
import { SecurityPage } from './pages/SecurityPage';
import { VehiclesPage } from './pages/VehiclesPage';
import { ViolationsPage } from './pages/ViolationsPage';

function RequireAuth({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-500">
        Проверяем сессию…
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  // Даже если компоненты успели отрисоваться из кэша, без согласия кабинет недоступен.
  if (!user.pdnConsentAt) return <ConsentModal />;
  return children;
}

function RequireRole({ roles, children }: { roles: Role[]; children: ReactNode }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

export function App() {
  // На GitHub Pages приложение живёт под /<repo-name>/, поэтому роутер учитывает базу Vite.
  const base = import.meta.env.BASE_URL;
  return (
    <BrowserRouter basename={base === '/' ? undefined : base}>
      <FullDemoHealthGate>
        <DemoBadge />
        <FullDemoBadge />
      <UpdateBanner />
      <InstallPrompt />
      <OfflineBanner />
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          {/* Гостевой голос по доверенности: без аккаунта и без меню личного кабинета. */}
          <Route path="/proxy-vote/:token" element={<ProxyVotePage />} />
          {/* Публичные документы по 152-ФЗ: доступны без входа и без согласия. */}
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/consent" element={<ConsentPage />} />
          <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
            <Route index element={<DashboardPage />} />
            <Route path="meters" element={<MetersPage />} />
            <Route path="invoices" element={<InvoicesPage />} />
            <Route path="funds" element={<TargetFundsPage />} />
            <Route
              path="polls"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <PollsPage />
                </RequireRole>
              }
            />
            <Route
              path="documents"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <GskDocumentsPage />
                </RequireRole>
              }
            />
            <Route
              path="proxies"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <ProxiesPage />
                </RequireRole>
              }
            />
            <Route
              path="tickets"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <TicketsPage />
                </RequireRole>
              }
            />
            <Route
              path="ads"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <AdsPage />
                </RequireRole>
              }
            />
            <Route
              path="violations"
              element={
                <RequireRole roles={OWNER_PORTAL_ROLES}>
                  <ViolationsPage />
                </RequireRole>
              }
            />
            <Route
              path="security"
              element={
                <RequireRole roles={SECURITY_ROLES}>
                  <SecurityPage />
                </RequireRole>
              }
            />
            <Route path="vehicles" element={<VehiclesPage />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route
              path="meetings"
              element={
                <RequireRole roles={BOARD_MEETING_ROLES}>
                  <MeetingsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/polls"
              element={
                <RequireRole roles={GOVERNANCE_MANAGER_ROLES}>
                  <AdminPollsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/proxies"
              element={
                <RequireRole roles={GOVERNANCE_MANAGER_ROLES}>
                  <AdminProxiesPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/documents"
              element={
                <RequireRole roles={GOVERNANCE_MANAGER_ROLES}>
                  <AdminDocumentsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/finance"
              element={
                <RequireRole roles={FINANCE_ROLES}>
                  <FinancePage />
                </RequireRole>
              }
            />
            <Route
              path="admin/billing"
              element={
                <RequireRole roles={BILLING_EDITOR_ROLES}>
                  <BillingAdminPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/meters"
              element={
                <RequireRole roles={ADMIN_PANEL_ROLES}>
                  <MeterReportsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/tickets"
              element={
                <RequireRole roles={TICKET_MODERATOR_ROLES}>
                  <AdminTicketsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/ads"
              element={
                <RequireRole roles={AD_MODERATOR_ROLES}>
                  <AdminAdsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/vehicle-alerts"
              element={
                <RequireRole roles={VEHICLE_ALERT_VIEWER_ROLES}>
                  <AdminVehicleAlertsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin/maintenance"
              element={
                <RequireRole roles={MAINTENANCE_LOG_VIEWER_ROLES}>
                  <AdminMaintenancePage />
                </RequireRole>
              }
            />
            <Route
              path="admin/violations"
              element={
                <RequireRole roles={VIOLATION_APPROVER_ROLES}>
                  <AdminViolationsPage />
                </RequireRole>
              }
            />
            <Route
              path="admin"
              element={
                <RequireRole roles={ADMIN_PANEL_ROLES}>
                  <AdminPage />
                </RequireRole>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </AuthProvider>
        <footer className="mx-auto max-w-5xl px-4 py-4">
          <AuthorCredit />
        </footer>
      </FullDemoHealthGate>
    </BrowserRouter>
  );
}
