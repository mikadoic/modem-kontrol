import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { ConnectionStatusInfo } from '../types/router';

interface ConnectionStatusCardProps {
  status: ConnectionStatusInfo;
  routerIp: string;
  onRefresh: () => void;
}

export function ConnectionStatusCard({
  status,
  routerIp,
  onRefresh,
}: ConnectionStatusCardProps) {
  const isChecking = status.state === 'checking';
  const isOnline = status.state === 'online';

  const cardSurface = isChecking
    ? 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
    : isOnline
      ? 'bg-emerald-50/70 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70'
      : 'bg-rose-50/70 dark:bg-rose-950/35 border-rose-200 dark:border-rose-800/70';

  const iconContainer = isChecking
    ? 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
    : isOnline
      ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
      : 'bg-rose-600 text-white dark:bg-rose-500 dark:text-slate-950';

  const headingColor = isChecking
    ? 'text-slate-900 dark:text-slate-100'
    : isOnline
      ? 'text-emerald-900 dark:text-emerald-200'
      : 'text-rose-900 dark:text-rose-200';

  const headlineText = isChecking
    ? 'Bağlantı Kontrol Ediliyor...'
    : isOnline
      ? 'İnternet Bağlı (Çevrimiçi)'
      : 'İnternet Yok (Çevrimdışı)';

  const descriptionText = isChecking
    ? 'Dış ağ erişimi (https://1.1.1.1) test ediliyor.'
    : isOnline
      ? 'Dış ağa erişim sorunsuz çalışıyor.'
      : status.errorDetail || 'Dış ağa ulaşılamıyor. Modem veya hat bağlantısını kontrol edin.';

  return (
    <section
      aria-live="polite"
      className={`rounded-3xl border p-6 transition-colors duration-200 ${cardSurface}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ${iconContainer}`}>
          {isChecking ? (
            <RefreshCw className="h-7 w-7 animate-spin" aria-hidden="true" />
          ) : isOnline ? (
            <Wifi className="h-7 w-7" aria-hidden="true" />
          ) : (
            <WifiOff className="h-7 w-7" aria-hidden="true" />
          )}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isChecking}
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-800 transition-transform active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 whitespace-nowrap shrink-0"
        >
          <RefreshCw
            className={`h-4 w-4 ${isChecking ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span>Durumu Yenile</span>
        </button>
      </div>

      <div className="mt-5">
        <h2 className={`text-2xl font-bold tracking-tight text-balance sm:text-3xl ${headingColor}`}>
          {headlineText}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {descriptionText}
        </p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 border-t border-slate-200/80 pt-4 text-xs text-slate-500 dark:border-slate-800/80 dark:text-slate-400">
        <span className="font-mono-tabular">Modem: {routerIp}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono-tabular">Hedef: {status.targetUrl}</span>
        {status.latencyMs !== null && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">Gecikme: {status.latencyMs} ms</span>
          </>
        )}
        {status.checkedAt && (
          <>
            <span aria-hidden="true">·</span>
            <span className="font-mono-tabular">Son kontrol: {status.checkedAt}</span>
          </>
        )}
      </div>
    </section>
  );
}
