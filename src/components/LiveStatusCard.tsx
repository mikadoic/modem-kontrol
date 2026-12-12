import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Circle,
  Globe,
  Loader2,
  X,
} from 'lucide-react';
import { Fragment } from 'react';
import { LIVE_AUTOMATION_STEPS } from '../services/liveAutomationService';
import { LiveAutomationState } from '../types/router';

interface LiveStatusCardProps {
  liveState: LiveAutomationState;
  routerModelLabel: string;
  onClose: () => void;
}

export function LiveStatusCard({
  liveState,
  routerModelLabel,
  onClose,
}: LiveStatusCardProps) {
  if (!liveState.isOpen && !liveState.errorMessage) return null;

  return (
    <section
      aria-live="polite"
      className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
            <Globe className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-900 dark:text-slate-100">
              Canlı Tarayıcı İzleme
            </h3>
            <p className="truncate text-xs text-slate-500 dark:text-slate-400">
              <span>{routerModelLabel}</span>
              {liveState.currentUrl && (
                <>
                  <span aria-hidden="true"> · </span>
                  <span className="font-mono-tabular">{liveState.currentUrl}</span>
                </>
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Canlı izleme durumunu kapat"
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {!liveState.errorMessage && (
        <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/70">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Adım Günlüğü (Canlı Log)
            </span>
            <span className="font-mono-tabular text-slate-500 dark:text-slate-400">
              {liveState.currentStep > 0 ? `${liveState.currentStep}/4` : '0/4'}
            </span>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center gap-x-1.5 gap-y-1.5 text-xs">
            {LIVE_AUTOMATION_STEPS.map((item, idx) => {
              const isDone =
                liveState.isCompleted || liveState.currentStep > item.step;
              const isActive =
                !liveState.isCompleted && liveState.currentStep === item.step;

              return (
                <Fragment key={item.step}>
                  <span
                    className={`inline-flex items-center gap-1 font-medium ${
                      isDone
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : isActive
                          ? 'font-semibold text-sky-700 dark:text-sky-300'
                          : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {isDone ? (
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    ) : isActive ? (
                      <Loader2
                        className="h-3.5 w-3.5 shrink-0 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Circle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    )}
                    <span>{item.label}</span>
                  </span>
                  {idx < LIVE_AUTOMATION_STEPS.length - 1 && (
                    <ArrowRight
                      className="h-3 w-3 shrink-0 text-slate-300 dark:text-slate-600"
                      aria-hidden="true"
                    />
                  )}
                </Fragment>
              );
            })}
          </div>

          {liveState.statusLine && (
            <p className="mt-2.5 border-t border-slate-200/80 pt-2 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300">
              Durum: {liveState.statusLine}
            </p>
          )}
        </div>
      )}

      {liveState.errorMessage && (
        <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-rose-50 p-4 text-sm leading-relaxed text-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
          <span>{liveState.errorMessage}</span>
        </div>
      )}
    </section>
  );
}
