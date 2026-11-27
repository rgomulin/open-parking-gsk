import type { ReactNode } from 'react';
import { Icon } from './Icon';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Loading() {
  return (
    <div className="flex items-center justify-center py-12 text-sm text-slate-500">
      <span className="mr-3 h-5 w-5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-600" />
      Загрузка…
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="mt-2 font-semibold underline" onClick={onRetry}>
          Повторить
        </button>
      )}
    </div>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="card text-center text-sm text-slate-500">{children}</div>;
}

const statusStyles: Record<string, string> = {
  UNPAID: 'bg-amber-100 text-amber-800',
  OVERDUE: 'bg-rose-100 text-rose-800',
  VERIFYING: 'bg-blue-100 text-blue-800',
  PAID: 'bg-emerald-100 text-emerald-800',
  NEW: 'bg-amber-100 text-amber-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  RESOLVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-slate-200 text-slate-700',
  ACTIVE: 'bg-emerald-100 text-emerald-800',
  DRAFT: 'bg-slate-200 text-slate-700',
  CLOSED: 'bg-slate-200 text-slate-700',
  PENDING_APPROVAL: 'bg-amber-100 text-amber-800',
  WARNING_ACTIVE: 'bg-rose-100 text-rose-800',
  BLOCKED: 'bg-rose-200 text-rose-900',
  OK: 'bg-emerald-100 text-emerald-800',
  ISSUE_FOUND: 'bg-amber-100 text-amber-800',
};

const statusLabels: Record<string, string> = {
  UNPAID: 'Не оплачена',
  OVERDUE: 'Просрочена',
  VERIFYING: 'На проверке',
  PAID: 'Оплачена',
  NEW: 'Новая',
  IN_PROGRESS: 'В работе',
  RESOLVED: 'Решена',
  REJECTED: 'Отклонена',
  ACTIVE: 'Активное',
  PENDING_APPROVAL: 'На утверждении',
  WARNING_ACTIVE: 'Предупреждение',
  BLOCKED: 'Проезд приостановлен',
  OK: 'Норма',
  ISSUE_FOUND: 'Проблема',
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={`badge ${statusStyles[status] ?? 'bg-slate-100 text-slate-700'}`}>
      {statusLabels[status] ?? status}
    </span>
  );
}

export function formatMoney(kopecks: number): string {
  return new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB' }).format(kopecks / 100);
}

export function formatNumber(value: number | string, digits = 2): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: digits }).format(Number(value));
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(iso));
}

export function RolePill({ role }: { role: string }) {
  const labels: Record<string, string> = {
    USER: 'Пайщик',
    BOARD_MEMBER: 'Правление',
    CHAIRMAN: 'Председатель',
    ACCOUNTANT: 'Бухгалтер',
    ADMIN: 'Администратор',
    SECURITY: 'Охрана',
  };
  return <span className="badge bg-brand-50 text-brand-700">{labels[role] ?? role}</span>;
}

export function SuccessNote({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
      <Icon name="check" size={18} />
      {children}
    </div>
  );
}
