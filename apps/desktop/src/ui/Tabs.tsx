import { ReactNode, useRef } from 'react';

export interface TabItem {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  testId?: string;
}

export interface TabsProps {
  items: TabItem[];
  value: string;
  onChange: (id: string) => void;
  variant?: 'underline' | 'segmented';
  ariaLabel: string;
  className?: string;
}

export function Tabs({
  items,
  value,
  onChange,
  variant = 'segmented',
  ariaLabel,
  className = '',
}: TabsProps) {
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleKeyDown = (idx: number, ev: React.KeyboardEvent<HTMLButtonElement>) => {
    const enabledIndices = items.map((item, i) => (item.disabled ? -1 : i)).filter((i) => i !== -1);
    if (enabledIndices.length === 0) return;

    const currentPos = enabledIndices.indexOf(idx);
    let nextIdx: number | undefined;
    if (ev.key === 'ArrowRight') {
      nextIdx = enabledIndices[(currentPos + 1) % enabledIndices.length];
    } else if (ev.key === 'ArrowLeft') {
      nextIdx = enabledIndices[(currentPos - 1 + enabledIndices.length) % enabledIndices.length];
    } else if (ev.key === 'Home') {
      nextIdx = enabledIndices[0];
    } else if (ev.key === 'End') {
      nextIdx = enabledIndices[enabledIndices.length - 1];
    }

    if (nextIdx !== undefined) {
      ev.preventDefault();
      btnRefs.current[nextIdx]?.focus();
      const targetItem = items[nextIdx];
      if (targetItem) onChange(targetItem.id);
    }
  };

  if (variant === 'underline') {
    return (
      <div
        role="tablist"
        aria-label={ariaLabel}
        className={`flex items-center gap-1 border-b border-kw-border-subtle ${className}`.trim()}
      >
        {items.map((item, idx) => {
          const active = item.id === value;
          return (
            <button
              key={item.id}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              disabled={item.disabled}
              data-testid={item.testId}
              onClick={() => onChange(item.id)}
              onKeyDown={(ev) => handleKeyDown(idx, ev)}
              className={[
                'inline-flex items-center gap-1.5 px-3 py-2 text-[13px] leading-5 font-medium border-b-2 -mb-px transition-colors duration-kw-fast ease-kw',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                active
                  ? 'border-kw-accent text-kw-text'
                  : 'border-transparent text-kw-text-muted hover:text-kw-text',
              ].join(' ')}
            >
              {item.icon && (
                <span aria-hidden="true" className="shrink-0 inline-flex">
                  {item.icon}
                </span>
              )}
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={`inline-flex items-center gap-1 p-1 rounded-kw-md bg-kw-bg border border-kw-border ${className}`.trim()}
    >
      {items.map((item, idx) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            ref={(el) => {
              btnRefs.current[idx] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            disabled={item.disabled}
            data-testid={item.testId}
            onClick={() => onChange(item.id)}
            onKeyDown={(ev) => handleKeyDown(idx, ev)}
            className={[
              'inline-flex items-center justify-center gap-1.5 px-2.5 h-7 min-h-[28px] rounded-kw-sm text-[12px] leading-4 font-medium transition-colors duration-kw-fast ease-kw',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              active
                ? 'bg-kw-accent text-kw-on-accent'
                : 'text-kw-text-muted hover:text-kw-text hover:bg-kw-raised',
            ].join(' ')}
          >
            {item.icon && (
              <span aria-hidden="true" className="shrink-0 inline-flex">
                {item.icon}
              </span>
            )}
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export type SegmentedControlProps = Omit<TabsProps, 'variant'>;

export function SegmentedControl(props: SegmentedControlProps) {
  return <Tabs {...props} variant="segmented" />;
}
