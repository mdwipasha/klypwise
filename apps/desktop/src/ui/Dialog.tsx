import { DEFAULT_LOCALE, SupportedLocale, t } from '@klypwise/i18n';
import { X } from 'lucide-react';
import { ReactNode, useEffect, useId, useRef } from 'react';
import { IconButton } from './IconButton';

export interface DialogProps {
  open: boolean;
  onClose?: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  closeOnEsc?: boolean;
  closeOnBackdrop?: boolean;
  showCloseButton?: boolean;
  locale?: SupportedLocale;
  maxWidthClass?: string;
  'data-testid'?: string;
}

const FOCUSABLE_SELECTOR =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  closeOnEsc = true,
  closeOnBackdrop = true,
  showCloseButton = Boolean(onClose),
  locale = DEFAULT_LOCALE,
  maxWidthClass = 'max-w-lg',
  'data-testid': testId,
}: DialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const focusTimer = window.setTimeout(() => {
      const panel = panelRef.current;
      if (!panel) return;
      const firstFocusable = panel.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      if (firstFocusable) {
        firstFocusable.focus();
      } else {
        panel.focus();
      }
    }, 0);

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && closeOnEsc && onClose) {
        ev.preventDefault();
        onClose();
        return;
      }
      if (ev.key === 'Tab' && panelRef.current) {
        const focusables = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        );
        if (focusables.length === 0) {
          ev.preventDefault();
          return;
        }
        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        if (ev.shiftKey && document.activeElement === first) {
          ev.preventDefault();
          last.focus();
        } else if (!ev.shiftKey && document.activeElement === last) {
          ev.preventDefault();
          first.focus();
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
      previousFocusRef.current?.focus();
    };
  }, [open, closeOnEsc, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-kw-backdrop"
      onMouseDown={(ev) => {
        if (closeOnBackdrop && onClose && ev.target === ev.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        data-testid={testId}
        className={[
          'w-full bg-kw-surface border border-kw-border rounded-kw-lg shadow-kw-floating',
          'transition-opacity duration-kw-panel ease-kw focus:outline-none',
          maxWidthClass,
        ].join(' ')}
      >
        <div className="flex items-start justify-between gap-3 px-5 pt-4 pb-3 border-b border-kw-border-subtle">
          <div className="space-y-1 min-w-0">
            <h2 id={titleId} className="text-[16px] leading-6 font-semibold text-kw-text">
              {title}
            </h2>
            {description && (
              <p id={descId} className="text-[12px] leading-4 text-kw-text-muted">
                {description}
              </p>
            )}
          </div>
          {showCloseButton && onClose && (
            <IconButton
              label={t('ui.close', undefined, locale)}
              size="28"
              variant="ghost"
              icon={<X size={16} strokeWidth={1.5} />}
              onClick={onClose}
            />
          )}
        </div>
        <div className="px-5 py-4 text-[13px] leading-5 text-kw-text">{children}</div>
        {footer && (
          <div className="px-5 py-3 border-t border-kw-border-subtle flex items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
