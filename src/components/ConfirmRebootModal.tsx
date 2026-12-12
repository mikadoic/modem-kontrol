import { AlertTriangle, X } from 'lucide-react';
import { useEffect } from 'react';

interface ConfirmRebootModalProps {
  isOpen: boolean;
  routerIp: string;
  routerModelLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmRebootModal({
  isOpen,
  routerIp,
  routerModelLabel,
  onCancel,
  onConfirm,
}: ConfirmRebootModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/60 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-reboot-title"
      onClick={onCancel}
    >
      <div
        className="pb-safe w-full max-w-md rounded-t-3xl border border-slate-200 bg-white p-6 shadow-2xl sm:rounded-3xl sm:pb-6 dark:border-slate-800 dark:bg-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mx-auto mb-4 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden dark:bg-slate-700" />

        <div className="flex items-start justify-between gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
            <AlertTriangle className="h-6 w-6" aria-hidden="true" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Kapat"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <h3
          id="confirm-reboot-title"
          className="mt-4 text-xl font-bold leading-snug text-slate-900 text-balance dark:text-slate-100"
        >
          Modemi yeniden başlatmak istediğinize emin misiniz?
        </h3>

        <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          <span className="font-mono-tabular font-medium text-slate-800 dark:text-slate-200">
            {routerIp}
          </span>{' '}
          adresindeki {routerModelLabel} modemi yeniden başlatılacak. Bu işlem sırasında internet ve
          Wi-Fi bağlantısı yaklaşık 2 dakika boyunca kesilecektir.
        </p>

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.99] sm:w-auto dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 whitespace-nowrap"
          >
            Vazgeç
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-2xl bg-rose-600 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-rose-700 active:scale-[0.98] sm:w-auto dark:bg-rose-500 dark:text-slate-950 dark:hover:bg-rose-400 whitespace-nowrap"
          >
            Evet, Yeniden Başlat
          </button>
        </div>
      </div>
    </div>
  );
}
