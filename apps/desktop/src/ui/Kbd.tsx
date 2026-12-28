import { ReactNode } from 'react';

export interface KbdProps {
  children: ReactNode;
  className?: string;
}

export function Kbd({ children, className = '' }: KbdProps) {
  return (
    <kbd
      className={[
        'inline-flex items-center justify-center px-1.5 py-0.5 text-[11px] leading-4',
        'font-mono kw-tnum text-kw-text-muted bg-kw-bg border border-kw-border rounded-kw-sm',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {children}
    </kbd>
  );
}
