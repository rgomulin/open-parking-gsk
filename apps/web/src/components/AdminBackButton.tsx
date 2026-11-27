import { Link } from 'react-router-dom';

/** Единая кнопка возврата из любого раздела панели управления в её обзор. */
export function AdminBackButton() {
  return (
    <Link to="/admin" className="btn-secondary shrink-0 !px-3 !py-2 text-xs">
      ← Назад
    </Link>
  );
}
