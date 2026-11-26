import { NavLink } from 'react-router-dom';

const links = [
  { to: '/admin', label: 'Обзор', end: true },
  { to: '/admin/polls', label: 'Голосования', end: false },
  { to: '/admin/proxies', label: 'Доверенности', end: false },
  { to: '/admin/documents', label: 'Документы ГСК', end: false },
  { to: '/admin/meters', label: 'Счётчики', end: false },
  { to: '/admin/billing', label: 'Начисления', end: false },
  { to: '/admin/finance', label: 'Финансы', end: false },
];

/** Единая навигация по разделам панели управления (mobile-first, горизонтальная лента). */
export function AdminSectionNav() {
  return (
    <nav className="no-scrollbar -mx-4 mb-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4">
      {links.map((link) => (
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
