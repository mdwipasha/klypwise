import { cloneElement, isValidElement, ReactElement, ReactNode, useId, useState } from 'react';
import { Kbd } from './Kbd';

export interface TooltipProps {
  content: ReactNode;
  shortcut?: string;
  children: ReactElement<React.HTMLAttributes<HTMLElement>>;
  side?: 'top' | 'bottom';
}

export function Tooltip({ content, shortcut, children, side = 'top' }: TooltipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const trigger = isValidElement(children)
    ? cloneElement(children, {
        'aria-describedby': open ? tooltipId : children.props['aria-describedby'],
        onMouseEnter: (ev: React.MouseEvent<HTMLElement>) => {
          setOpen(true);
          children.props.onMouseEnter?.(ev);
        },
        onMouseLeave: (ev: React.MouseEvent<HTMLElement>) => {
          setOpen(false);
          children.props.onMouseLeave?.(ev);
        },
        onFocus: (ev: React.FocusEvent<HTMLElement>) => {
          setOpen(true);
          children.props.onFocus?.(ev);
        },
        onBlur: (ev: React.FocusEvent<HTMLElement>) => {
          setOpen(false);
          children.props.onBlur?.(ev);
        },
        onKeyDown: (ev: React.KeyboardEvent<HTMLElement>) => {
          if (ev.key === 'Escape') setOpen(false);
          children.props.onKeyDown?.(ev);
        },
      })
    : children;

  return (
    <span className="relative inline-flex">
      {trigger}
      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={[
            'pointer-events-none absolute left-1/2 -translate-x-1/2 z-50 whitespace-nowrap',
            'inline-flex items-center gap-1.5 px-2 py-1 rounded-kw-sm',
            'bg-kw-surface border border-kw-border text-[11px] leading-4 text-kw-text shadow-kw-floating',
            side === 'top' ? 'bottom-full mb-1.5' : 'top-full mt-1.5',
          ].join(' ')}
        >
          <span>{content}</span>
          {shortcut && <Kbd className="text-[10px] py-0">{shortcut}</Kbd>}
        </span>
      )}
    </span>
  );
}
