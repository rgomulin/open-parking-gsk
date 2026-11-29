import { NavLink } from 'react-router-dom';
import {
  AD_MODERATOR_ROLES,
  ADMIN_PANEL_ROLES,
  BILLING_EDITOR_ROLES,
  FINANCE_ROLES,
  GOVERNANCE_MANAGER_ROLES,
  MAINTENANCE_LOG_VIEWER_ROLES,
  METER_REPORT_ROLES,
  TICKET_MODERATOR_ROLES,
  VEHICLE_ALERT_VIEWER_ROLES,
  VIOLATION_APPROVER_ROLES,
  type UserRole as Role,
} from '@gsk/shared';
import { useAuth } from '../auth/AuthContext';

const links: Array<{ to: string; label: string; end: boolean; roles: Role[] }> = [
  { to: '/admin', label: 'Обзор', end: true, roles: ADMIN_PANEL_ROLES },
  { to: '/admin/polls', label: 'Голосования', end: false, roles: GOVERNANCE_MANAGER_ROLES },
  { to: '/admin/proxies', label: 'Доверенности', end: false, roles: GOVERNANCE_MANAGER_ROLES },
  { to: '/admin/documents', label: 'Документы ГСК', end: false, roles: GOVERNANCE_MANAGER_ROLES },
  { to: '/admin/meters', label: 'Счётчики', end: false, roles: METER_REPORT_ROLES },
  { to: '/admin/billing', label: 'Начисления', end: false, roles: BILLING_EDITOR_ROLES },
  { to: '/admin/finance', label: 'Финансы', end: false, roles: FINANCE_ROLES },
  { to: '/admin/tickets', label: 'Заявки', end: false, roles: TICKET_MODERATOR_ROLES },
  { to: '/admin/ads', label: 'Объявления', end: false, roles: AD_MODERATOR_ROLES },
  { to: '/admin/vehicle-alerts', label: 'Обращения по авто', end: false, roles: VEHICLE_ALERT_VIEWER_ROLES },
  { to: '/admin/maintenance', label: 'Обходы и ППР', end: false, roles: MAINTENANCE_LOG_VIEWER_ROLES },
  { to: '/admin/violations', label: 'Нарушения', end: false, roles: VIOLATION_APPROVER_ROLES },
];

/** Единая навигация по разделам панели управления (mobile-first, горизонтальная лента). */
export function AdminSectionNav() {
  const { user } = useAuth();
  const visible = links.filter((link) => user && link.roles.includes(user.role));
  return (
    <nav className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
      {visible.map((link) => (
        <NavLink
          key={link.to}
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            `shrink-0 border-b-2 px-3 py-2 text-sm font-medium ${
              isActive
                ? 'border-brand-600 text-brand-700'
                : 'border-transparent text-slate-500 hover:text-slate-800'
            }`
          }
        >
          {link.label}
        </NavLink>
      ))}
    </nav>
  );
}
