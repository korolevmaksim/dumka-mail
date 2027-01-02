import { useEffect, useState } from 'react';
import { CircleCheck, CircleAlert, Info, TriangleAlert, X } from 'lucide-react';
import { subscribeToasts, ToastInput, ToastType } from '../lib/toastBus';

interface ToastItem extends ToastInput {
  id: string;
}

const ICON: Record<ToastType, typeof Info> = { success: CircleCheck, error: CircleAlert, warning: TriangleAlert, info: Info };

export function ToastHost() {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    return subscribeToasts((t) => {
      const id = crypto.randomUUID();
      const item: ToastItem = { duration: 4500, type: 'info', ...t, id };
      setToasts((prev) => [...prev.slice(-3), item]);
      if (item.duration && item.duration > 0) {
        setTimeout(() => setToasts((prev) => prev.filter((x) => x.id !== id)), item.duration);
      }
    });
  }, []);

  const dismiss = (id: string) => setToasts((prev) => prev.filter((x) => x.id !== id));

  return (
    <div role="status" aria-live="polite" className="shell-toasts">
      {toasts.map((t) => {
        const Icon = ICON[t.type || 'info'];
        return (
          <div key={t.id} className="shell-toast fade-in-up" data-tone={t.type || 'info'}>
            <Icon aria-hidden="true" />
            <span className="min-w-0 flex-1 [overflow-wrap:anywhere]" title={t.message}>{t.message}</span>
            {t.actionLabel && <button type="button" onClick={() => { t.onAction?.(); dismiss(t.id); }}>{t.actionLabel}</button>}
            <button type="button" data-quiet aria-label="Dismiss notification" onClick={() => dismiss(t.id)}><X size={14} aria-hidden="true" /></button>
          </div>
        );
      })}
    </div>
  );
}
