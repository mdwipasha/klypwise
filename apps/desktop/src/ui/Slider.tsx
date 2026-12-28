import { useId } from 'react';

export interface SliderProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  label?: string;
  valueLabel?: string;
  disabled?: boolean;
  id?: string;
  'data-testid'?: string;
  ariaLabel?: string;
}

export function Slider({
  value,
  onChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  valueLabel,
  disabled = false,
  id,
  'data-testid': testId,
  ariaLabel,
}: SliderProps) {
  const autoId = useId();
  const sliderId = id ?? autoId;
  const span = max > min ? max - min : 1;
  const pct = Math.min(100, Math.max(0, ((value - min) / span) * 100));

  return (
    <div className="w-full space-y-1.5">
      {(label || valueLabel) && (
        <div className="flex items-center justify-between gap-2 text-[12px] leading-4">
          {label && (
            <label htmlFor={sliderId} className="font-medium text-kw-text-muted">
              {label}
            </label>
          )}
          {valueLabel && (
            <span className="font-mono kw-tnum text-kw-text text-[11px]">{valueLabel}</span>
          )}
        </div>
      )}
      <div
        className={`relative flex items-center h-7 min-h-[28px] ${
          disabled ? 'opacity-50 cursor-not-allowed' : ''
        }`}
      >
        <div className="w-full h-1.5 rounded-kw-full bg-kw-raised overflow-hidden">
          <div
            className="h-full bg-kw-accent rounded-kw-full transition-[width] duration-kw-fast ease-kw"
            style={{ width: `${pct}%` }}
          />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute w-3.5 h-3.5 -translate-x-1/2 rounded-kw-full bg-kw-text border-2 border-kw-accent"
          style={{ left: `${pct}%` }}
        />
        <input
          id={sliderId}
          data-testid={testId}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={disabled}
          aria-label={ariaLabel ?? label}
          onChange={(ev) => onChange(Number(ev.target.value))}
          className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent"
        />
      </div>
    </div>
  );
}
