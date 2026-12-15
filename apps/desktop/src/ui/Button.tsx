import { forwardRef, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = '28' | '32' | '38' | '40' | '44' | 'sm' | 'md' | 'lg' | 'hero';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<ButtonSize, string> = {
  '28': 'h-7 min-h-[28px] px-2.5 text-[12px] leading-4 rounded-kw-sm gap-1.5',
  sm: 'h-7 min-h-[28px] px-2.5 text-[12px] leading-4 rounded-kw-sm gap-1.5',
  '32': 'h-8 min-h-[32px] px-3.5 text-[13px] leading-5 rounded-kw-md gap-2',
  md: 'h-8 min-h-[32px] px-3.5 text-[13px] leading-5 rounded-kw-md gap-2',
  '38': 'h-[38px] min-h-[38px] px-4 text-[13px] leading-5 rounded-kw-md gap-2',
  '40': 'h-10 min-h-[40px] px-4 text-[13px] leading-5 rounded-kw-md gap-2',
  lg: 'h-10 min-h-[40px] px-4 text-[13px] leading-5 rounded-kw-md gap-2',
  '44': 'h-11 min-h-[44px] px-5 text-[14px] leading-5 rounded-kw-md gap-2',
  hero: 'h-11 min-h-[44px] px-5 text-[14px] leading-5 rounded-kw-md gap-2',
};

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-kw-accent text-kw-on-accent font-medium hover:bg-kw-accent-hover active:opacity-90 border border-transparent',
  secondary:
    'bg-kw-raised text-kw-text font-medium border border-kw-border hover:border-kw-text-muted active:bg-kw-surface',
  ghost:
    'bg-transparent text-kw-text-muted font-medium border border-transparent hover:bg-kw-raised hover:text-kw-text active:bg-kw-surface',
  danger:
    'bg-kw-danger-weak text-kw-danger font-medium border border-kw-danger/40 hover:bg-kw-danger hover:text-kw-on-accent active:opacity-90',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = '32',
    loading = false,
    leftIcon,
    rightIcon,
    fullWidth = false,
    disabled,
    className = '',
    type = 'button',
    children,
    ...rest
  },
  ref
) {
  const isDisabled = Boolean(disabled || loading);

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-variant={variant}
      data-size={size}
      className={[
        'inline-flex items-center justify-center whitespace-nowrap select-none',
        'transition-colors duration-kw-fast ease-kw',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg',
        'disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none',
        SIZE_CLASSES[size],
        VARIANT_CLASSES[variant],
        fullWidth ? 'w-full' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {loading ? (
        <Loader2 size={14} strokeWidth={1.5} className="animate-spin shrink-0" aria-hidden="true" />
      ) : (
        leftIcon && (
          <span className="shrink-0 inline-flex items-center" aria-hidden="true">
            {leftIcon}
          </span>
        )
      )}
      {children}
      {!loading && rightIcon && (
        <span className="shrink-0 inline-flex items-center" aria-hidden="true">
          {rightIcon}
        </span>
      )}
    </button>
  );
});
