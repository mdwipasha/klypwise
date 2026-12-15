import { forwardRef, ReactNode, useId } from 'react';

export type InputSize = '28' | '32' | '38' | '44';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size'> {
  label?: string;
  hint?: string;
  error?: string;
  size?: InputSize;
  leftAddon?: ReactNode;
  rightAddon?: ReactNode;
  mono?: boolean;
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<InputSize, string> = {
  '28': 'h-7 min-h-[28px] px-2.5 text-[12px] leading-4 rounded-kw-sm',
  '32': 'h-8 min-h-[32px] px-3 text-[13px] leading-5 rounded-kw-md',
  '38': 'h-[38px] min-h-[38px] px-3 text-[13px] leading-5 rounded-kw-md',
  '44': 'h-11 min-h-[44px] px-3.5 text-[14px] leading-5 rounded-kw-md',
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  {
    label,
    hint,
    error,
    size = '38',
    leftAddon,
    rightAddon,
    mono = false,
    fullWidth = true,
    disabled,
    id,
    className = '',
    ...rest
  },
  ref
) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const errorId = `${inputId}-error`;
  const hintId = `${inputId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');

  return (
    <div className={fullWidth ? 'w-full space-y-1.5' : 'inline-flex flex-col space-y-1.5'}>
      {label && (
        <label
          htmlFor={inputId}
          className="block text-[12px] leading-4 font-medium text-kw-text-muted"
        >
          {label}
        </label>
      )}
      <div
        className={[
          'flex items-center gap-2 bg-kw-bg border transition-colors duration-kw-fast ease-kw',
          error
            ? 'border-kw-danger focus-within:border-kw-danger'
            : 'border-kw-border focus-within:border-kw-accent',
          disabled ? 'opacity-50 cursor-not-allowed' : '',
          SIZE_CLASSES[size],
          fullWidth ? 'w-full' : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {leftAddon && (
          <span className="shrink-0 inline-flex items-center text-kw-text-muted" aria-hidden="true">
            {leftAddon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            'w-full bg-transparent text-kw-text placeholder:text-kw-text-muted focus:outline-none min-w-0',
            mono ? 'font-mono kw-tnum' : '',
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        />
        {rightAddon && (
          <span className="shrink-0 inline-flex items-center text-kw-text-muted">{rightAddon}</span>
        )}
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-[11px] leading-4 text-kw-danger">
          {error}
        </p>
      )}
      {!error && hint && (
        <p id={hintId} className="text-[11px] leading-4 text-kw-text-muted">
          {hint}
        </p>
      )}
    </div>
  );
});
