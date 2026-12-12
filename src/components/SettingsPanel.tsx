import { Check, Eye, EyeOff, RotateCcw, Save } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';
import { RouterModel, RouterSettings } from '../types/router';
import { DEFAULT_ROUTER_SETTINGS } from '../utils/storage';
import { RouterModelSelector } from './RouterModelSelector';

interface SettingsPanelProps {
  settings: RouterSettings;
  onSave: (next: RouterSettings) => void;
}

export function SettingsPanel({ settings, onSave }: SettingsPanelProps) {
  const [model, setModel] = useState<RouterModel>(settings.model);
  const [ipAddress, setIpAddress] = useState(settings.ipAddress);
  const [username, setUsername] = useState(settings.username);
  const [password, setPassword] = useState(settings.password);
  const [showPassword, setShowPassword] = useState(false);
  const [savedFeedback, setSavedFeedback] = useState(false);

  useEffect(() => {
    setModel(settings.model);
    setIpAddress(settings.ipAddress);
    setUsername(settings.username);
    setPassword(settings.password);
  }, [settings]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave({
      model,
      ipAddress: ipAddress.trim() || DEFAULT_ROUTER_SETTINGS.ipAddress,
      username: username.trim() || DEFAULT_ROUTER_SETTINGS.username,
      password,
    });
    setSavedFeedback(true);
    window.setTimeout(() => setSavedFeedback(false), 2500);
  };

  const handleResetDefaults = () => {
    setModel(DEFAULT_ROUTER_SETTINGS.model);
    setIpAddress(DEFAULT_ROUTER_SETTINGS.ipAddress);
    setUsername(DEFAULT_ROUTER_SETTINGS.username);
    setPassword('');
  };

  return (
    <section className="rounded-3xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Modem Ayarları
          </h2>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Bilgiler cihazınızdaki yerel depolamaya (localStorage) kaydedilir.
          </p>
        </div>

        <button
          type="button"
          onClick={handleResetDefaults}
          title="Varsayılanlara Sıfırla"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Varsayılan</span>
        </button>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <RouterModelSelector value={model} onChange={setModel} />

        <div>
          <label
            htmlFor="router-ip"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Modem IP Adresi
          </label>
          <input
            id="router-ip"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={ipAddress}
            onChange={(e) => setIpAddress(e.target.value)}
            placeholder="192.168.1.1"
            className="font-mono-tabular mt-1.5 min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none transition-colors focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-900"
          />
        </div>

        <div>
          <label
            htmlFor="router-username"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Kullanıcı Adı
          </label>
          <input
            id="router-username"
            type="text"
            autoCapitalize="none"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="admin"
            className="mt-1.5 min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 outline-none transition-colors focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-900"
          />
        </div>

        <div>
          <label
            htmlFor="router-password"
            className="block text-sm font-semibold text-slate-800 dark:text-slate-200"
          >
            Modem Şifresi
          </label>
          <div className="relative mt-1.5">
            <input
              id="router-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Modem arayüz şifreniz"
              className="min-h-[48px] w-full rounded-2xl border border-slate-200 bg-slate-50 py-3 pl-4 pr-14 text-base text-slate-900 outline-none transition-colors focus:border-sky-500 focus:bg-white dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100 dark:focus:border-sky-400 dark:focus:bg-slate-900"
            />
            <button
              type="button"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
              className="absolute right-1.5 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-200/60 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              {showPassword ? (
                <EyeOff className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Eye className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="submit"
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-5 py-3 text-sm font-semibold text-white transition-all hover:bg-slate-800 active:scale-[0.98] dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            {savedFeedback ? (
              <>
                <Check className="h-4 w-4" aria-hidden="true" />
                <span>Ayarlar Kaydedildi</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Ayarları Kaydet</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
