import { forwardRef, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type IconButtonVariant = 'secondary' | 'ghost' | 'danger' | 'primary';
export type IconButtonSize = '28' | '32';

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  label: string;
  icon: ReactNode;
  variant?: IconButtonVariant;
  size?: IconButtonSize;
  loading?: boolean;
  shortcut?: string;
}

const SIZE_CLASSES: Record<IconButtonSize, string> = {
  '28': 'w-7 h-7 min-w-[28px] min-h-[28px] rounded-kw-sm',
  '32': 'w-8 h-8 min-w-[32px] min-h-[32px] rounded-kw-md',
};

const VARIANT_CLASSES: Record<IconButtonVariant, string> = {
  primary: 'bg-kw-accent text-kw-on-accent hover:bg-kw-accent-hover border border-transparent',
  secondary:
    'bg-kw-raised text-kw-text border border-kw-border hover:border-kw-text-muted active:bg-kw-surface',
  ghost:
    'bg-transparent text-kw-text-muted border border-transparent hover:bg-kw-raised hover:text-kw-text',
  danger:
    'bg-kw-danger-weak text-kw-danger border border-kw-danger/40 hover:bg-kw-danger hover:text-kw-on-accent',
};

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  {
    label,
    icon,
    variant = 'ghost',
    size = '28',
    loading = false,
    shortcut,
    disabled,
    className = '',
    type = 'button',
    title,
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);
  const tooltipText = title ?? (shortcut ? `${label} (${shortcut})` : label);

  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={tooltipText}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      className={[
        'inline-flex items-center justify-center shrink-0 select-none',
        'transition-colors duration-kw-fast ease-kw',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading ? (
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin" aria-hidden="true" />
      ) : (
        <span className="inline-flex items-center justify-center" aria-hidden="true">
          {icon}
        </span>
      )}
    </button>
  );
});
