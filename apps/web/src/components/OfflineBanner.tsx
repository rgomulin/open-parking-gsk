import { useEffect, useState } from 'react';

/** Спринт 9.5: предупреждение о потере сети — данные могут быть устаревшими. */
export function OfflineBanner() {
  const [offline, setOffline] = useState(
    typeof navigator !== 'undefined' && !navigator.onLine,
  );

  useEffect(() => {
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  if (!offline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-8 z-30 border-b border-amber-200 bg-amber-100 px-3 py-1 text-center text-[11px] font-semibold text-amber-900"
    >
      Нет сети — могут быть устаревшие данные. В лёгком демо всё сохранено в браузере.
    </div>
  );
}
