import { ReactNode } from 'react';

export type ChipTone = 'neutral' | 'accent' | 'warning' | 'danger' | 'info';

export interface ChipProps {
  children: ReactNode;
  tone?: ChipTone;
  dot?: boolean;
  icon?: ReactNode;
  mono?: boolean;
  className?: string;
  'data-testid'?: string;
}

const TONE_CLASSES: Record<ChipTone, string> = {
  neutral: 'bg-kw-raised border-kw-border text-kw-text-muted',
  accent: 'bg-kw-accent-weak border-kw-accent/35 text-kw-accent',
  warning: 'bg-kw-warning-weak border-kw-warning/40 text-kw-warning',
  danger: 'bg-kw-danger-weak border-kw-danger/40 text-kw-danger',
  info: 'bg-kw-info-weak border-kw-info/40 text-kw-info',
};

const DOT_CLASSES: Record<ChipTone, string> = {
  neutral: 'bg-kw-text-muted',
  accent: 'bg-kw-accent',
  warning: 'bg-kw-warning',
  danger: 'bg-kw-danger',
  info: 'bg-kw-info',
};

export function Chip({
  children,
  tone = 'neutral',
  dot = false,
  icon,
  mono = false,
  className = '',
  'data-testid': testId,
}: ChipProps) {
  return (
    <span
      data-testid={testId}
      data-tone={tone}
      className={[
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-kw-sm border text-[11px] leading-4 font-medium whitespace-nowrap',
        TONE_CLASSES[tone],
        mono ? 'font-mono kw-tnum' : '',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {dot && (
        <span
          aria-hidden="true"
          className={`w-1.5 h-1.5 rounded-kw-full shrink-0 ${DOT_CLASSES[tone]}`}
        />
      )}
      {icon && (
        <span aria-hidden="true" className="shrink-0 inline-flex items-center">
          {icon}
        </span>
      )}
      <span>{children}</span>
    </span>
  );
}

export type StatusBadgeProps = ChipProps;
export const StatusBadge = Chip;
