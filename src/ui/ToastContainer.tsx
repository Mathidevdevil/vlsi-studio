import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useToastStore } from './toastStore';

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismissToast = useToastStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      aria-label="Notifications"
      className="fixed bottom-8 right-3 z-50 flex max-w-sm flex-col gap-1.5"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-xs shadow-lg backdrop-blur ${
            t.kind === 'error'
              ? 'border-red-500/40 bg-red-950/90 text-red-100'
              : t.kind === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/90 text-emerald-100'
                : 'border-slate-700 bg-slate-900/95 text-slate-100'
          }`}
        >
          <span className="flex items-center gap-2">
            {t.kind === 'error' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            ) : t.kind === 'success' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-blue-400" />
            )}
            <span>{t.message}</span>
          </span>
          <button
            type="button"
            onClick={() => {
              dismissToast(t.id);
            }}
            aria-label="Dismiss notification"
            className="rounded p-0.5 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
