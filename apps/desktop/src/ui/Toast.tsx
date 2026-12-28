import { DEFAULT_LOCALE, SupportedLocale, t } from '@klypwise/i18n';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { IconButton } from './IconButton';

export type ToastTone = 'neutral' | 'accent' | 'warning' | 'danger' | 'info';

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastInput {
  title: string;
  description?: string;
  tone?: ToastTone;
  durationMs?: number;
  actions?: ToastAction[];
}

export interface ToastItem extends ToastInput {
  id: string;
  tone: ToastTone;
}

interface ToastContextValue {
  pushToast: (toast: ToastInput) => string;
  dismissToast: (id: string) => void;
  toasts: ToastItem[];
}

const ToastContext = createContext<ToastContextValue>({
  pushToast: () => '',
  dismissToast: () => undefined,
  toasts: [],
});

const TONE_ICONS: Record<ToastTone, ReactNode> = {
  neutral: <Info size={16} strokeWidth={1.5} className="text-kw-text-muted" />,
  accent: <CheckCircle2 size={16} strokeWidth={1.5} className="text-kw-accent" />,
  info: <Info size={16} strokeWidth={1.5} className="text-kw-info" />,
  warning: <AlertTriangle size={16} strokeWidth={1.5} className="text-kw-warning" />,
  danger: <AlertCircle size={16} strokeWidth={1.5} className="text-kw-danger" />,
};

export function ToastProvider({
  children,
  locale = DEFAULT_LOCALE,
}: {
  children: ReactNode;
  locale?: SupportedLocale;
}) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const pushToast = useCallback((input: ToastInput): string => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const item: ToastItem = {
      ...input,
      id,
      tone: input.tone ?? 'neutral',
    };
    setToasts((prev) => [...prev.slice(-3), item]);
    const duration = input.durationMs ?? 4000;
    if (duration > 0) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((tItem) => tItem.id !== id));
      }, duration);
    }
    return id;
  }, []);

  return (
    <ToastContext.Provider value={{ pushToast, dismissToast, toasts }}>
      {children}
      <div
        aria-live="polite"
        aria-relevant="additions"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none"
      >
        {toasts.map((item) => (
          <div
            key={item.id}
            role="status"
            data-testid={`toast-${item.tone}`}
            className="pointer-events-auto flex items-start gap-2.5 p-3 rounded-kw-md bg-kw-surface border border-kw-border shadow-kw-floating text-kw-text"
          >
            <span aria-hidden="true" className="shrink-0 mt-0.5">
              {TONE_ICONS[item.tone]}
            </span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-[13px] leading-5 font-medium text-kw-text">{item.title}</div>
              {item.description && (
                <div className="text-[12px] leading-4 text-kw-text-muted">{item.description}</div>
              )}
              {item.actions && item.actions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2 pt-1.5">
                  {item.actions.map((act) => (
                    <button
                      key={act.label}
                      type="button"
                      onClick={() => {
                        act.onClick();
                        dismissToast(item.id);
                      }}
                      className="text-[11px] leading-4 font-medium px-2 py-0.5 rounded-kw-sm bg-kw-raised border border-kw-border text-kw-text hover:border-kw-text-muted transition-colors duration-kw-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
                    >
                      {act.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <IconButton
              label={t('ui.close', undefined, locale)}
              size="28"
              variant="ghost"
              icon={<X size={14} strokeWidth={1.5} />}
              onClick={() => dismissToast(item.id)}
            />
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  return useContext(ToastContext);
}
