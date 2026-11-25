import { useEffect } from 'react';
import { Icon } from './Icon';

export interface PhotoPreview {
  url: string;
  caption: string;
}

/** Полноэкранный просмотр фото на мобильном (закрытие по Escape или тапу по фону). */
export function PhotoModal({
  preview,
  onClose,
}: {
  preview: PhotoPreview | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [preview, onClose]);

  if (!preview) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/95 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={preview.caption}
      onClick={onClose}
    >
      <div className="mb-3 flex items-center justify-between gap-3 text-white">
        <p className="min-w-0 flex-1 truncate text-sm">{preview.caption}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Закрыть фото"
          className="rounded-xl p-2 text-white hover:bg-white/10"
        >
          <Icon name="close" size={22} />
        </button>
      </div>
      <img
        src={preview.url}
        alt={preview.caption}
        className="min-h-0 flex-1 rounded-2xl object-contain"
        onClick={(event) => event.stopPropagation()}
      />
    </div>
  );
}
