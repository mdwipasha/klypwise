import { useId } from 'react';

export interface SwitchProps {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
  id?: string;
  'data-testid'?: string;
  ariaLabel?: string;
}

export function Switch({
  checked,
  onCheckedChange,
  label,
  description,
  disabled = false,
  id,
  'data-testid': testId,
  ariaLabel,
}: SwitchProps) {
  const autoId = useId();
  const switchId = id ?? autoId;

  return (
    <div className="inline-flex items-start gap-2.5 min-h-[28px]">
      <button
        id={switchId}
        data-testid={testId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? label}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        className={[
          'relative inline-flex items-center shrink-0 w-9 h-5 rounded-kw-full border transition-colors duration-kw-fast ease-kw mt-0.5',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent focus-visible:ring-offset-2 focus-visible:ring-offset-kw-bg',
          'disabled:opacity-50 disabled:cursor-not-allowed',
          checked
            ? 'bg-kw-accent border-kw-accent'
            : 'bg-kw-raised border-kw-border hover:border-kw-text-muted',
        ].join(' ')}
      >
        <span
          aria-hidden="true"
          className={[
            'inline-block w-3.5 h-3.5 rounded-kw-full transition-transform duration-kw-fast ease-kw',
            checked ? 'translate-x-[18px] bg-kw-on-accent' : 'translate-x-[2px] bg-kw-text',
          ].join(' ')}
        />
      </button>
      {(label || description) && (
        <label
          htmlFor={switchId}
          className={`flex flex-col cursor-pointer select-none ${
            disabled ? 'opacity-50 cursor-not-allowed' : ''
          }`}
        >
          {label && <span className="text-[13px] leading-5 font-medium text-kw-text">{label}</span>}
          {description && (
            <span className="text-[11px] leading-4 text-kw-text-muted">{description}</span>
          )}
        </label>
      )}
    </div>
  );
}
