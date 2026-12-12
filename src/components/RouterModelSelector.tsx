import { ROUTER_MODEL_OPTIONS, RouterModel } from '../types/router';

interface RouterModelSelectorProps {
  value: RouterModel;
  onChange: (model: RouterModel) => void;
  disabled?: boolean;
  label?: string;
}

export function RouterModelSelector({
  value,
  onChange,
  disabled = false,
  label = 'Modem Modeli',
}: RouterModelSelectorProps) {
  return (
    <div>
      <span className="block text-sm font-semibold text-slate-800 dark:text-slate-200">
        {label}
      </span>
      <div
        role="group"
        aria-label={label}
        className="mt-2 grid grid-cols-1 gap-1.5 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 sm:grid-cols-2 dark:border-slate-800 dark:bg-slate-950"
      >
        {ROUTER_MODEL_OPTIONS.map((option) => {
          const isSelected = value === option.id;
          return (
            <button
              key={option.id}
              type="button"
              disabled={disabled}
              aria-pressed={isSelected}
              onClick={() => onChange(option.id)}
              className={`min-h-[48px] rounded-xl px-3.5 py-2.5 text-left transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${
                isSelected
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-800 dark:text-slate-100'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
            >
              <span className="block truncate text-sm font-semibold">{option.label}</span>
              <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                {option.firmwareLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
