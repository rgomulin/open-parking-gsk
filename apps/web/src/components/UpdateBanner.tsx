import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

/**
 * Баннер «Доступна новая версия». Появляется, когда service worker нашёл свежую сборку
 * на GitHub Pages. Без него браузер может продолжать показывать старое меню и кнопки
 * (пока пользователь сам не обновит страницу), что выглядит как «ничего не нажимается».
 */
export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({ immediate: true });
  const [updating, setUpdating] = useState(false);

  if (!needRefresh) return null;

  const update = async () => {
    setUpdating(true);
    try {
      await updateServiceWorker(true);
    } finally {
      setUpdating(false);
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-3 bottom-20 z-40 rounded-2xl border border-brand-200 bg-white p-4 shadow-xl md:inset-x-auto md:bottom-4 md:right-4 md:w-96"
    >
      <p className="text-sm font-bold text-slate-900">Доступна новая версия сайта</p>
      <p className="mt-1 text-xs text-slate-600">
        Нажмите «Обновить», чтобы увидеть последние изменения. Ваши данные сохранятся.
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className="btn flex-1 !py-2 text-xs"
          disabled={updating}
          onClick={() => void update()}
        >
          {updating ? 'Обновляем…' : 'Обновить'}
        </button>
        <button
          type="button"
          className="btn-secondary !py-2 text-xs"
          onClick={() => setNeedRefresh(false)}
        >
          Позже
        </button>
      </div>
    </div>
  );
}
