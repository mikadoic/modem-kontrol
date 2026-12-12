import { CheckCircle2, Loader2, RotateCcw, XCircle } from 'lucide-react';
import { RebootProcessState } from '../types/router';

interface RebootCountdownCardProps {
  process: RebootProcessState;
  routerModelLabel: string;
  totalSeconds: number;
  onReset: () => void;
  onCheckConnectionNow: () => void;
}

export function RebootCountdownCard({
  process,
  routerModelLabel,
  totalSeconds,
  onReset,
  onCheckConnectionNow,
}: RebootCountdownCardProps) {
  if (process.stage === 'idle') return null;

  const isCountdown = process.stage === 'countdown';
  const isCompleted = process.stage === 'completed';
  const isError = process.stage === 'error';
  const isAuthInProgress = !isCountdown && !isCompleted && !isError;

  const elapsed = Math.max(0, totalSeconds - process.secondsRemaining);
  const progressPercent = isCompleted
    ? 100
    : isCountdown
      ? Math.min(100, Math.round((elapsed / totalSeconds) * 100))
      : 0;

  const minutes = Math.floor(process.secondsRemaining / 60);
  const seconds = process.secondsRemaining % 60;
  const formattedTimer = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return (
    <section
      aria-live="polite"
      className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {routerModelLabel} · Yeniden Başlatma İşlemi
          </p>
          <h3 className="mt-1 text-lg font-bold text-slate-900 dark:text-slate-100">
            {isError
              ? 'İşlem Tamamlanamadı'
              : isCompleted
                ? 'Yeniden Başlatma Tamamlandı'
                : isCountdown
                  ? 'Modem Yeniden Başlatılıyor'
                  : 'Modem Komutu Hazırlanıyor'}
          </h3>
        </div>

        <div className="shrink-0">
          {isAuthInProgress && (
            <Loader2 className="h-6 w-6 animate-spin text-sky-600 dark:text-sky-400" aria-hidden="true" />
          )}
          {isCompleted && (
            <CheckCircle2 className="h-6 w-6 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          )}
          {isError && (
            <XCircle className="h-6 w-6 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          )}
        </div>
      </div>

      {isAuthInProgress && (
        <div className="mt-5 space-y-2.5">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            {process.stageMessage}
          </p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div className="h-full w-2/3 animate-pulse rounded-full bg-sky-600 dark:bg-sky-400" />
          </div>
        </div>
      )}

      {isCountdown && (
        <div className="mt-5">
          <div className="flex items-baseline justify-between gap-4">
            <span className="font-mono-tabular text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              {formattedTimer}
            </span>
            <span className="font-mono-tabular text-sm font-semibold text-sky-700 dark:text-sky-300">
              %{progressPercent} · {process.secondsRemaining} sn
            </span>
          </div>

          <div
            className="mt-3 h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
            role="progressbar"
            aria-valuenow={progressPercent}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="h-full rounded-full bg-sky-600 transition-all duration-500 dark:bg-sky-400"
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            Modem yeniden açılıyor ve DSL/Fiber bağlantısını kuruyor. Sayaç tamamlandığında
            internet bağlantısı otomatik kontrol edilecektir.
          </p>

          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onCheckConnectionNow}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-4 py-2 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              Bağlantıyı Şimdi Test Et
            </button>
          </div>
        </div>
      )}

      {isCompleted && (
        <div className="mt-4 space-y-4">
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            120 saniyelik bekleme süresi tamamlandı. Yukarıdaki durum kartından güncel dış ağ
            erişimini görebilirsiniz.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={onCheckConnectionNow}
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              Durumu Yenile
            </button>
            <button
              type="button"
              onClick={onReset}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              <span>Kapat</span>
            </button>
          </div>
        </div>
      )}

      {isError && (
        <div className="mt-4 space-y-4">
          <p className="rounded-2xl bg-rose-50 p-4 text-sm leading-relaxed text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
            {process.errorMessage}
          </p>
          <button
            type="button"
            onClick={onReset}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Tamam</span>
          </button>
        </div>
      )}
    </section>
  );
}
