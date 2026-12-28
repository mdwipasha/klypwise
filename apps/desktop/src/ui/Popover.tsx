import { ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Kbd } from './Kbd';

export interface PopoverProps {
  trigger: (props: {
    open: boolean;
    toggle: () => void;
    'aria-expanded': boolean;
    'aria-controls': string;
  }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  className?: string;
}

export function Popover({ trigger, children, align = 'left', className = '' }: PopoverProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const contentId = useId();

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: MouseEvent) => {
      if (rootRef.current && ev.target instanceof Node && !rootRef.current.contains(ev.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={`relative inline-block ${className}`.trim()}>
      {trigger({
        open,
        toggle: () => setOpen((prev) => !prev),
        'aria-expanded': open,
        'aria-controls': contentId,
      })}
      {open && (
        <div
          id={contentId}
          className={[
            'absolute mt-1.5 min-w-[180px] z-40 rounded-kw-md bg-kw-surface border border-kw-border shadow-kw-floating p-1',
            align === 'right' ? 'right-0' : 'left-0',
          ].join(' ')}
        >
          {typeof children === 'function' ? children(() => setOpen(false)) : children}
        </div>
      )}
    </div>
  );
}

export interface MenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface MenuProps {
  trigger: (props: {
    open: boolean;
    toggle: () => void;
    'aria-expanded': boolean;
    'aria-controls': string;
  }) => ReactNode;
  items: MenuItem[];
  ariaLabel: string;
  align?: 'left' | 'right';
}

export function Menu({ trigger, items, ariaLabel, align = 'left' }: MenuProps) {
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  return (
    <Popover trigger={trigger} align={align}>
      {(close) => (
        <div
          role="menu"
          aria-label={ariaLabel}
          className="space-y-0.5"
          onKeyDown={(ev) => {
            const enabled = items
              .map((item, idx) => (item.disabled ? -1 : idx))
              .filter((idx) => idx !== -1);
            if (enabled.length === 0) return;
            const focusedIdx = itemRefs.current.findIndex((el) => el === document.activeElement);
            const curPos = enabled.indexOf(focusedIdx);
            if (ev.key === 'ArrowDown') {
              ev.preventDefault();
              const next = enabled[(curPos + 1) % enabled.length]!;
              itemRefs.current[next]?.focus();
            } else if (ev.key === 'ArrowUp') {
              ev.preventDefault();
              const prev = enabled[(curPos <= 0 ? enabled.length : curPos) - 1]!;
              itemRefs.current[prev]?.focus();
            } else if (ev.key === 'Home') {
              ev.preventDefault();
              itemRefs.current[enabled[0]!]?.focus();
            } else if (ev.key === 'End') {
              ev.preventDefault();
              itemRefs.current[enabled[enabled.length - 1]!]?.focus();
            }
          }}
        >
          {items.map((item, idx) => (
            <button
              key={item.id}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                item.onSelect();
                close();
              }}
              className={[
                'w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-kw-sm text-left text-[13px] leading-5',
                'transition-colors duration-kw-fast ease-kw focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-kw-accent',
                'disabled:opacity-50 disabled:cursor-not-allowed',
                item.danger
                  ? 'text-kw-danger hover:bg-kw-danger-weak'
                  : 'text-kw-text hover:bg-kw-raised',
              ].join(' ')}
            >
              <span className="inline-flex items-center gap-2 min-w-0 truncate">
                {item.icon && (
                  <span aria-hidden="true" className="shrink-0 inline-flex text-kw-text-muted">
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </span>
              {item.shortcut && <Kbd>{item.shortcut}</Kbd>}
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
