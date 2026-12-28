import { ReactNode } from 'react';

export type PanelTone = 'surface' | 'raised' | 'bg';
export type PanelPadding = 'none' | 'sm' | 'md' | 'lg';

export interface PanelProps extends React.HTMLAttributes<HTMLElement> {
  tone?: PanelTone;
  padding?: PanelPadding;
  subtleBorder?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
}

const TONE_CLASSES: Record<PanelTone, string> = {
  surface: 'bg-kw-surface',
  raised: 'bg-kw-raised',
  bg: 'bg-kw-bg',
};

const PAD_CLASSES: Record<PanelPadding, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
};

export function Panel({
  tone = 'surface',
  padding = 'md',
  subtleBorder = false,
  header,
  footer,
  className = '',
  children,
  ...rest
}: PanelProps) {
  return (
    <section
      className={[
        'rounded-kw-lg border overflow-hidden',
        subtleBorder ? 'border-kw-border-subtle' : 'border-kw-border',
        TONE_CLASSES[tone],
        header || footer ? '' : PAD_CLASSES[padding],
        className,
      ]
        .filter(Boolean)
        .join(' ')}
      {...rest}
    >
      {header && (
        <div className="px-4 py-3 border-b border-kw-border-subtle flex items-center justify-between gap-2">
          {header}
        </div>
      )}
      {header || footer ? <div className={PAD_CLASSES[padding]}>{children}</div> : children}
      {footer && (
        <div className="px-4 py-3 border-t border-kw-border-subtle bg-kw-bg/40">{footer}</div>
      )}
    </section>
  );
}
