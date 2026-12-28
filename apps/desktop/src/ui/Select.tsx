import { ChevronDown } from 'lucide-react';
import { forwardRef, useId } from 'react';

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps
  extends Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'size' | 'children'> {
  label?: string;
  options: SelectOption[];
  error?: string;
  hint?: string;
  size?: '28' | '32' | '38';
  fullWidth?: boolean;
}

const SIZE_CLASSES: Record<'28' | '32' | '38', string> = {
  '28': 'h-7 min-h-[28px] pl-2.5 pr-7 text-[12px] leading-4 rounded-kw-sm',
  '32': 'h-8 min-h-[32px] pl-3 pr-8 text-[13px] leading-5 rounded-kw-md',
  '38': 'h-[38px] min-h-[38px] pl-3 pr-8 text-[13px] leading-5 rounded-kw-md',
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  {
    label,
    options,
    error,
    hint,
    size = '38',
    fullWidth = true,
    disabled,
    id,
    className = '',
    ...rest
  },
  ref
) {
  const autoId = useId();
  const selectId = id ?? autoId;
  const errorId = `${selectId}-error`;
  const hintId = `${selectId}-hint`;
  const describedBy = [error ? errorId : null, hint ? hintId : null].filter(Boolean).join(' ');

  return (
    <div className={fullWidth ? 'w-full space-y-1.5' : 'inline-flex flex-col space-y-1.5'}>
      {label && (
        <label
          htmlFor={selectId}
          className="block text-[12px] leading-4 font-medium text-kw-text-muted"
        >
          {label}
        </label>
      )}
      <div className={fullWidth ? 'relative w-full' : 'relative inline-block'}>
        <select
          ref={ref}
          id={selectId}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          className={[
            'appearance-none w-full bg-kw-bg border text-kw-text',
            'transition-colors duration-kw-fast ease-kw',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg',
            'disabled:opacity-50 disabled:cursor-not-allowed',
            error ? 'border-kw-danger' : 'border-kw-border hover:border-kw-text-muted',
            SIZE_CLASSES[size],
            className,
          ]
            .filter(Boolean)
            .join(' ')}
          {...rest}
        >
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              disabled={opt.disabled}
              className="bg-kw-surface text-kw-text"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={16}
          strokeWidth={1.5}
          aria-hidden="true"
          className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-kw-text-muted"
        />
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
