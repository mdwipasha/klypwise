import { ReactNode } from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  description: string;
  icon?: ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  actionDisabled?: boolean;
  className?: string;
  'data-testid'?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  actionDisabled = false,
  className = '',
  'data-testid': testId,
}: EmptyStateProps) {
  return (
    <section
      data-testid={testId}
      className={[
        'rounded-kw-lg bg-kw-surface border border-kw-border p-8 text-center flex flex-col items-center justify-center gap-3',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {icon && (
        <span aria-hidden="true" className="text-kw-text-muted inline-flex items-center">
          {icon}
        </span>
      )}
      <div className="space-y-1 max-w-md">
        <h3 className="text-[14px] leading-5 font-semibold text-kw-text">{title}</h3>
        <p className="text-[13px] leading-5 text-kw-text-muted">{description}</p>
      </div>
      {actionLabel && onAction && (
        <Button variant="primary" size="32" disabled={actionDisabled} onClick={onAction}>
          {actionLabel}
        </Button>
      )}
    </section>
  );
}
