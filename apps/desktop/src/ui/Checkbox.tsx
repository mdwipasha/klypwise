import { Check, Minus } from 'lucide-react';
import { useEffect, useId, useRef } from 'react';

export interface CheckboxProps {
  checked: boolean;
  indeterminate?: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  'data-testid'?: string;
  ariaLabel?: string;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onCheckedChange,
  label,
  description,
  disabled = false,
  id,
  'data-testid': testId,
  ariaLabel,
}: CheckboxProps) {
  const autoId = useId();
  const checkboxId = id ?? autoId;
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.indeterminate = indeterminate;
    }
  }, [indeterminate]);

  const active = checked || indeterminate;

  return (
    <label
      htmlFor={checkboxId}
      className={[
        'inline-flex items-start gap-2.5 min-h-[28px] py-0.5 select-none',
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
      ].join(' ')}
    >
      <span className="relative inline-flex items-center justify-center w-4 h-4 mt-0.5 shrink-0">
        <input
          ref={inputRef}
          id={checkboxId}
          data-testid={testId}
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-label={ariaLabel ?? label}
          onChange={(ev) => onCheckedChange(ev.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className={[
            'w-4 h-4 rounded-[4px] border flex items-center justify-center transition-colors duration-kw-fast ease-kw',
            'peer-focus-visible:outline-none peer-focus-visible:ring-2 peer-focus-visible:ring-kw-accent peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-kw-bg',
            active
              ? 'bg-kw-accent border-kw-accent text-kw-on-accent'
              : 'bg-kw-bg border-kw-border hover:border-kw-text-muted',
          ].join(' ')}
        >
          {indeterminate ? (
            <Minus size={12} strokeWidth={2} />
          ) : checked ? (
            <Check size={12} strokeWidth={2} />
          ) : null}
        </span>
      </span>
      {(label || description) && (
        <span className="flex flex-col">
          {label && <span className="text-[13px] leading-5 text-kw-text">{label}</span>}
          {description && (
            <span className="text-[11px] leading-4 text-kw-text-muted">{description}</span>
          )}
        </span>
      )}
    </label>
  );
}
