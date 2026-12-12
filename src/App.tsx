import { Capacitor } from '@capacitor/core';
import { Eye, Moon, Power, Router, Settings, Sun } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ConfirmRebootModal } from './components/ConfirmRebootModal';
import { ConnectionStatusCard } from './components/ConnectionStatusCard';
import { LiveStatusCard } from './components/LiveStatusCard';
import { RebootCountdownCard } from './components/RebootCountdownCard';
import { RouterModelSelector } from './components/RouterModelSelector';
import { SettingsPanel } from './components/SettingsPanel';
import {
  LiveAutomationSession,
  startLiveWebViewAutomation,
} from './services/liveAutomationService';
import { checkInternetConnection } from './services/networkService';
import { rebootSelectedRouter } from './services/routerService';
import {
  ConnectionStatusInfo,
  getRouterModelOption,
  LiveAutomationState,
  RebootProcessState,
  RouterModel,
  RouterSettings,
  ThemeMode,
} from './types/router';
import {
  loadRouterSettings,
  loadThemePreference,
  normalizeRouterHost,
  saveRouterSettings,
  saveThemePreference,
} from './utils/storage';

const REBOOT_COUNTDOWN_SECONDS = 120;

type MobileTab = 'control' | 'settings';

export default function App() {
  const [settings, setSettings] = useState<RouterSettings>(() => loadRouterSettings());
  const [theme, setTheme] = useState<ThemeMode>(() => loadThemePreference());
  const [activeTab, setActiveTab] = useState<MobileTab>('control');
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatusInfo>({
    state: 'checking',
    checkedAt: null,
    latencyMs: null,
    targetUrl: 'https://1.1.1.1',
    errorDetail: null,
  });

  const [rebootProcess, setRebootProcess] = useState<RebootProcessState>({
    stage: 'idle',
    stageMessage: '',
    errorMessage: null,
    secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
  });

  const [liveState, setLiveState] = useState<LiveAutomationState>({
    isOpen: false,
    currentStep: 0,
    currentUrl: '',
    statusLine: '',
    errorMessage: null,
    isCompleted: false,
    isNativeWebView: Capacitor.isNativePlatform(),
  });

  const countdownTimerRef = useRef<number | null>(null);
  const liveSessionRef = useRef<LiveAutomationSession | null>(null);
  const liveCompletionTimerRef = useRef<number | null>(null);
  const liveCompletedRef = useRef(false);
  const selectedModelOption = getRouterModelOption(settings.model);
  const liveTargetUrl = `http://${normalizeRouterHost(settings.ipAddress) || '192.168.1.1'}`;

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveThemePreference(theme);
  }, [theme]);

  const handleCheckConnection = useCallback(async () => {
    setConnectionStatus((prev) => ({
      ...prev,
      state: 'checking',
      errorDetail: null,
    }));

    const result = await checkInternetConnection();
    setConnectionStatus(result);
  }, []);

  useEffect(() => {
    handleCheckConnection();
  }, [handleCheckConnection]);

  useEffect(() => {
    if (rebootProcess.stage !== 'countdown') {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
      return;
    }

    countdownTimerRef.current = window.setInterval(() => {
      setRebootProcess((prev) => {
        if (prev.stage !== 'countdown') return prev;
        if (prev.secondsRemaining <= 1) {
          return {
            stage: 'completed',
            stageMessage: '120 saniyelik yeniden başlatma süresi tamamlandı.',
            errorMessage: null,
            secondsRemaining: 0,
          };
        }
        return {
          ...prev,
          secondsRemaining: prev.secondsRemaining - 1,
        };
      });
    }, 1000);

    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
      }
    };
  }, [rebootProcess.stage]);

  useEffect(() => {
    if (rebootProcess.stage === 'completed') {
      handleCheckConnection();
    }
  }, [rebootProcess.stage, handleCheckConnection]);

  const handleSaveSettings = (nextSettings: RouterSettings) => {
    const saved = saveRouterSettings(nextSettings);
    setSettings(saved);
  };

  const handleQuickModelChange = (model: RouterModel) => {
    const saved = saveRouterSettings({
      ...settings,
      model,
    });
    setSettings(saved);
  };

  const handleStartReboot = async () => {
    setIsConfirmModalOpen(false);
    setActiveTab('control');

    setRebootProcess({
      stage: 'fetching_login_token',
      stageMessage:
        settings.model === 'tplink_w8961n'
          ? 'TP-Link giriş sayfasından oturum bilgileri alınıyor...'
          : 'ZTE XML servisinden Frm_Logintoken alınıyor...',
      errorMessage: null,
      secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
    });

    try {
      await rebootSelectedRouter(settings, (stage, message) => {
        setRebootProcess((prev) => ({
          ...prev,
          stage,
          stageMessage: message,
        }));
      });

      setRebootProcess({
        stage: 'countdown',
        stageMessage: 'Modem yeniden başlatılıyor...',
        errorMessage: null,
        secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
      });
    } catch (err) {
      setRebootProcess({
        stage: 'error',
        stageMessage: '',
        errorMessage:
          err instanceof Error ? err.message : 'Modem yeniden başlatılamadı.',
        secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
      });
    }
  };

  const handleResetRebootState = () => {
    setRebootProcess({
      stage: 'idle',
      stageMessage: '',
      errorMessage: null,
      secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
    });
  };

  const closeLiveAutomation = useCallback(async () => {
    if (liveCompletionTimerRef.current !== null) {
      window.clearTimeout(liveCompletionTimerRef.current);
      liveCompletionTimerRef.current = null;
    }

    const activeSession = liveSessionRef.current;
    liveSessionRef.current = null;

    if (activeSession) {
      await activeSession.close();
    }

    setLiveState((prev) => ({
      ...prev,
      isOpen: false,
      errorMessage: null,
    }));
  }, []);

  useEffect(() => {
    return () => {
      if (liveCompletionTimerRef.current !== null) {
        window.clearTimeout(liveCompletionTimerRef.current);
      }
      if (liveSessionRef.current) {
        void liveSessionRef.current.close();
      }
    };
  }, []);

  const handleOpenLiveWatch = useCallback(async () => {
    liveCompletedRef.current = false;
    if (liveCompletionTimerRef.current !== null) {
      window.clearTimeout(liveCompletionTimerRef.current);
      liveCompletionTimerRef.current = null;
    }
    if (liveSessionRef.current) {
      await liveSessionRef.current.close();
      liveSessionRef.current = null;
    }

    setActiveTab('control');
    setLiveState({
      isOpen: true,
      currentStep: 1,
      currentUrl: liveTargetUrl,
      statusLine: '1. Giriş sayfası açılıyor...',
      errorMessage: null,
      isCompleted: false,
      isNativeWebView: Capacitor.isNativePlatform(),
    });

    try {
      const session = await startLiveWebViewAutomation(settings, {
        onStep: (step, statusLine) => {
          setLiveState((prev) => ({
            ...prev,
            currentStep: step,
            statusLine,
          }));
        },
        onUrlChange: (url) => {
          setLiveState((prev) => ({
            ...prev,
            currentUrl: url,
          }));
        },
        onCompleted: () => {
          if (liveCompletedRef.current) return;
          liveCompletedRef.current = true;

          setLiveState((prev) => ({
            ...prev,
            currentStep: 4,
            statusLine: '4. Komut onaylandı · WebView 3 sn sonra kapatılacak',
            isCompleted: true,
          }));

          liveCompletionTimerRef.current = window.setTimeout(() => {
            void closeLiveAutomation().then(() => {
              setRebootProcess({
                stage: 'countdown',
                stageMessage: 'Modem yeniden başlatılıyor...',
                errorMessage: null,
                secondsRemaining: REBOOT_COUNTDOWN_SECONDS,
              });
            });
          }, 3000);
        },
        onClosed: () => {
          liveSessionRef.current = null;
          if (liveCompletionTimerRef.current !== null) {
            window.clearTimeout(liveCompletionTimerRef.current);
            liveCompletionTimerRef.current = null;
          }
          setLiveState((prev) => ({
            ...prev,
            isOpen: false,
          }));
        },
        onError: (message) => {
          setLiveState((prev) => ({
            ...prev,
            isOpen: false,
            errorMessage: message,
          }));
        },
      });

      liveSessionRef.current = session;
    } catch (err) {
      setLiveState((prev) => ({
        ...prev,
        isOpen: false,
        errorMessage:
          err instanceof Error ? err.message : 'Canlı tarayıcı otomasyonu başlatılamadı.',
      }));
    }
  }, [settings, liveTargetUrl, closeLiveAutomation]);

  const isRebootBusy =
    (rebootProcess.stage !== 'idle' &&
      rebootProcess.stage !== 'completed' &&
      rebootProcess.stage !== 'error') ||
    liveState.isOpen;

  return (
    <div className="pt-safe pb-safe lg:pb-0 min-h-screen bg-slate-50 text-slate-900 transition-colors duration-200 dark:bg-slate-950 dark:text-slate-100">
      {/* Compact Sticky Top App Bar */}
      <header className="pt-safe sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-12 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-2.5 min-w-0">
            <Router className="h-5 w-5 shrink-0 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <span className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Modem Yöneticisi
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
            aria-label={theme === 'dark' ? 'Açık temaya geç' : 'Koyu temaya geç'}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-slate-100 shrink-0"
          >
            {theme === 'dark' ? (
              <Sun className="h-5 w-5" aria-hidden="true" />
            ) : (
              <Moon className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="pb-safe-content mx-auto max-w-6xl px-4 pt-5 sm:px-6 lg:pb-12">
        {/* Quiet unboxed device metadata */}
        <div className="mb-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span>{selectedModelOption.label}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">{selectedModelOption.firmwareLabel}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono-tabular">Yerel Ağ: {settings.ipAddress}</span>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Primary Control Column */}
          <div
            className={`space-y-6 lg:col-span-7 ${
              activeTab === 'control' ? 'block' : 'hidden lg:block'
            }`}
          >
            <ConnectionStatusCard
              status={connectionStatus}
              routerIp={settings.ipAddress}
              onRefresh={handleCheckConnection}
            />

            <RebootCountdownCard
              process={rebootProcess}
              routerModelLabel={selectedModelOption.label}
              totalSeconds={REBOOT_COUNTDOWN_SECONDS}
              onReset={handleResetRebootState}
              onCheckConnectionNow={handleCheckConnection}
            />

            <LiveStatusCard
              liveState={liveState}
              routerModelLabel={selectedModelOption.label}
              onClose={() => {
                void closeLiveAutomation();
              }}
            />

            {/* Primary Reboot Action & Quick Router Model Selection */}
            <section className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <RouterModelSelector
                value={settings.model}
                onChange={handleQuickModelChange}
                disabled={isRebootBusy}
                label="Modem Modeli"
              />

              <div className="mt-5 space-y-4 border-t border-slate-100 pt-5 dark:border-slate-800">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                    Modem Kontrolü
                  </h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Arka planda hızlı yeniden başlatma veya gömülü tarayıcı üzerinden adım adım canlı izleme başlatın.
                  </p>
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <button
                    type="button"
                    onClick={() => setIsConfirmModalOpen(true)}
                    disabled={isRebootBusy}
                    className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl bg-rose-600 px-6 py-3.5 text-base font-bold text-white transition-all hover:bg-rose-700 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm dark:bg-rose-500 dark:text-slate-950 dark:hover:bg-rose-400 whitespace-nowrap shrink-0"
                  >
                    <Power className="h-5 w-5" aria-hidden="true" />
                    <span>Modemi Yeniden Başlat</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      void handleOpenLiveWatch();
                    }}
                    disabled={isRebootBusy}
                    className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-2xl border border-sky-200 bg-sky-50 px-5 py-3.5 text-base font-bold text-sky-800 transition-all hover:bg-sky-100 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto sm:text-sm dark:border-sky-800/80 dark:bg-sky-950/60 dark:text-sky-200 dark:hover:bg-sky-900/60 whitespace-nowrap shrink-0"
                  >
                    <Eye className="h-5 w-5" aria-hidden="true" />
                    <span>Modemi Yeniden Başlat (Canlı İzle)</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          {/* Settings Column */}
          <div
            className={`lg:col-span-5 ${
              activeTab === 'settings' ? 'block' : 'hidden lg:block'
            }`}
          >
            <SettingsPanel settings={settings} onSave={handleSaveSettings} />
          </div>
        </div>
      </main>

      {/* Mobile One-Handed Bottom Thumb Navigation */}
      <nav
        aria-label="Alt gezinme"
        className="pb-safe fixed bottom-0 left-0 right-0 z-40 grid grid-cols-2 items-center border-t border-slate-200/90 bg-white/95 pt-1.5 backdrop-blur-md lg:hidden dark:border-slate-800/90 dark:bg-slate-950/95"
      >
        <button
          type="button"
          onClick={() => setActiveTab('control')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
            activeTab === 'control'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <Router className="h-5 w-5" aria-hidden="true" />
          <span>Kontrol</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors ${
            activeTab === 'settings'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
          }`}
        >
          <Settings className="h-5 w-5" aria-hidden="true" />
          <span>Ayarlar</span>
        </button>
      </nav>

      <ConfirmRebootModal
        isOpen={isConfirmModalOpen}
        routerIp={settings.ipAddress}
        routerModelLabel={selectedModelOption.label}
        onCancel={() => setIsConfirmModalOpen(false)}
        onConfirm={handleStartReboot}
      />
    </div>
  );
}
