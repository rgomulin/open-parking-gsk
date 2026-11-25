import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import {
  ADMIN_PANEL_ROLES,
  BILLING_EDITOR_ROLES,
  BOARD_MEETING_ROLES,
  FINANCE_ROLES,
  USER_ROLES,
  UserRole,
  type UserRole as Role,
} from '@gsk/shared';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AppLayout } from './components/AppLayout';
import { ConsentModal } from './components/ConsentModal';
import { AdsPage } from './pages/AdsPage';
import { AdminPage } from './pages/AdminPage';
import { BillingAdminPage } from './pages/BillingAdminPage';
import { ConsentPage } from './pages/ConsentPage';
import { DashboardPage } from './pages/DashboardPage';
import { FinancePage } from './pages/FinancePage';
import { InvoicesPage } from './pages/InvoicesPage';
import { LoginPage } from './pages/LoginPage';
import { PrivacyPage } from './pages/PrivacyPage';
import { MeetingsPage } from './pages/MeetingsPage';
import { MeterReportsPage } from './pages/MeterReportsPage';
import { MetersPage } from './pages/MetersPage';
import { PollsPage } from './pages/PollsPage';
import { ProfilePage } from './pages/ProfilePage';
import { TicketsPage } from './pages/TicketsPage';
import { TargetFundsPage } from './pages/TargetFundsPage';

/** Бухгалтер не участвует в голосованиях, заявках и объявлениях. */
const NON_ACCOUNTANT_ROLES = USER_ROLES.filter((role) => role !== UserRole.ACCOUNTANT);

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
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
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
                <RequireRole roles={NON_ACCOUNTANT_ROLES}>
                  <PollsPage />
                </RequireRole>
              }
            />
            <Route
              path="tickets"
              element={
                <RequireRole roles={NON_ACCOUNTANT_ROLES}>
                  <TicketsPage />
                </RequireRole>
              }
            />
            <Route
              path="ads"
              element={
                <RequireRole roles={NON_ACCOUNTANT_ROLES}>
                  <AdsPage />
                </RequireRole>
              }
            />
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
    </BrowserRouter>
  );
}
